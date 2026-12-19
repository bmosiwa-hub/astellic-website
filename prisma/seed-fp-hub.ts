/**
 * FP Financing Hub seed, run against the hub's own database (FP_HUB_DATABASE_URL).
 * Safe to run repeatedly: it only creates what is missing and never overwrites
 * anything an analyst has edited.
 *
 *   npm run fp-hub:seed                                         6 workspaces + reference lists
 *   npm run fp-hub:seed -- --create-admin you@x.com --name "Your Name"
 *                                       also create the first Administrator; asks for the
 *                                       password in the terminal (hidden, never an argument)
 *   npm run fp-hub:seed -- --grant you@x.com                    make an existing hub account an Administrator
 *
 * It creates no financial figures, documents or indicator values.
 * A new hub database is set up first with scripts/fp-hub/setup-db.ts.
 */
import { existsSync, readFileSync } from "fs";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";
import { INITIAL_WORKSPACES, ROADMAP_CRITERIA, WORKSPACE_SECTIONS } from "../lib/fp-hub/constants";
import { SEED_COMMODITIES, SEED_INDICATORS, SEED_MECHANISMS, SEED_SOURCES } from "../lib/fp-hub/reference-data";

// Local runs read .env.local; on a server the variables are already set.
if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const hubUrl = process.env.FP_HUB_DATABASE_URL?.trim().replace(/^["']|["']$/g, "");
if (!hubUrl) throw new Error("FP_HUB_DATABASE_URL is not set.");
if (hubUrl === process.env.DATABASE_URL?.trim()) throw new Error("FP_HUB_DATABASE_URL is the website's database. The hub needs its own.");
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: hubUrl }) });

async function seedCountries() {
  for (let i = 1; i <= INITIAL_WORKSPACES; i++) {
    const slotLabel = `Country ${i}`;
    const existing = await prisma.fpCountry.findUnique({ where: { slotLabel } });
    const country =
      existing ??
      (await prisma.fpCountry.create({
        data:
          i === 1
            ? {
                // Malawi is the pilot named in the assignment brief. Fiscal-year
                // dates are not assumed: they are entered per year with a source.
                slotLabel,
                name: "Malawi",
                isoCode: "MWI",
                confirmed: true,
                isPilot: true,
                localCurrency: "MWK",
                sortOrder: i,
                notes: "Pilot country. Confirm the fiscal-year calendar for each year analysed from the budget documents before entering financial years.",
              }
            : { slotLabel, sortOrder: i, notes: "Country not yet confirmed by the client." },
      }));
    for (const s of WORKSPACE_SECTIONS) {
      await prisma.fpWorkspaceSection.upsert({
        where: { countryId_sectionKey: { countryId: country.id, sectionKey: s.key } },
        update: {},
        create: { countryId: country.id, sectionKey: s.key },
      });
    }
  }
}

async function seedReference() {
  for (const [i, c] of ROADMAP_CRITERIA.entries()) {
    await prisma.fpRoadmapCriterion.upsert({
      where: { code: c.code },
      update: {},
      create: { code: c.code, title: c.title, guidance: c.guidance, sortOrder: i + 1 },
    });
  }
  for (const m of SEED_MECHANISMS) {
    await prisma.fpFinancingMechanism.upsert({ where: { code: m.code }, update: {}, create: { ...m } });
  }
  for (const ind of SEED_INDICATORS) {
    await prisma.fpIndicatorDefinition.upsert({ where: { code: ind.code }, update: {}, create: { ...ind } });
  }
  for (const [i, c] of SEED_COMMODITIES.entries()) {
    await prisma.fpCommodityCategory.upsert({
      where: { code: c.code },
      update: {},
      create: { code: c.code, name: c.name, method: c.method, sortOrder: i + 1 },
    });
  }
  for (const s of SEED_SOURCES) {
    await prisma.fpFinancingSource.upsert({ where: { name: s.name }, update: {}, create: { ...s } });
  }
}

/** Reads a line without echoing it. Needs an interactive terminal. */
function askHidden(question: string): Promise<string> {
  const stdin = process.stdin;
  if (!stdin.isTTY) throw new Error("Run this in an interactive terminal: the password is typed at a prompt, never passed as an argument.");
  process.stdout.write(question);
  return new Promise((resolve, reject) => {
    let buf = "";
    const done = (fn: () => void) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.off("data", onData);
      process.stdout.write("\n");
      fn();
    };
    const onData = (chunk: string) => {
      for (const c of chunk) {
        if (c === "\r" || c === "\n") return done(() => resolve(buf));
        if (c === "\u0003") return done(() => reject(new Error("Cancelled.")));
        if (c === "\u007f" || c === "\b") buf = buf.slice(0, -1);
        else buf += c;
      }
    };
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    stdin.resume();
    stdin.on("data", onData);
  });
}

/** Creates a hub-only account with Administrator rights (all countries). */
async function createAdmin(email: string, name: string) {
  email = email.toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error(`"${email}" isn't a valid email.`);
  if (!name.trim()) throw new Error('Give the administrator\'s name with --name "Full Name".');
  if (await prisma.user.findUnique({ where: { email } })) {
    console.log(`${email} already has a hub account; making it an Administrator instead.`);
    return grantAdmin(email);
  }
  const password = await askHidden(`Password for ${email} (at least 12 characters): `);
  if (password.length < 12) throw new Error("Use at least 12 characters. Nothing was created.");
  if ((await askHidden("Type it again: ")) !== password) throw new Error("The passwords don't match. Nothing was created.");
  // AI use stays off until the client's authorisation is recorded.
  await prisma.user.create({
    data: {
      name: name.trim(),
      email,
      passwordHash: await bcrypt.hash(password, 12),
      role: "STAFF",
      astelfinAccess: false,
      mustChangePassword: false,
      permissions: {},
      fpMember: { create: { role: "ADMIN", allCountries: true } },
    },
  });
  console.log(`${email} created as an FP Financing Hub Administrator (all countries). Sign in at /fp_financing_hub/portal/login.`);
}

async function grantAdmin(email: string) {
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!user) throw new Error(`No hub account with email ${email}. Use --create-admin to create one.`);
  // AI use stays off until the client's authorisation is recorded.
  await prisma.fpMember.upsert({
    where: { userId: user.id },
    update: { role: "ADMIN", active: true, allCountries: true },
    create: { userId: user.id, role: "ADMIN", allCountries: true },
  });
  console.log(`${user.email} is now an FP Financing Hub Administrator (all countries).`);
}

async function main() {
  await seedCountries();
  await seedReference();
  const counts = await Promise.all([
    prisma.fpCountry.count(),
    prisma.fpWorkspaceSection.count(),
    prisma.fpRoadmapCriterion.count(),
    prisma.fpFinancingMechanism.count(),
    prisma.fpIndicatorDefinition.count(),
    prisma.fpCommodityCategory.count(),
    prisma.fpFinancingSource.count(),
  ]);
  console.log(
    `FP Hub seed done: ${counts[0]} workspaces, ${counts[1]} sections, ${counts[2]} roadmap criteria, ` +
      `${counts[3]} mechanisms, ${counts[4]} indicators, ${counts[5]} commodity categories, ${counts[6]} financing sources.`,
  );
  const args = process.argv.slice(2);
  const arg = (flag: string) => {
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const createEmail = arg("--create-admin");
  if (createEmail) await createAdmin(createEmail, arg("--name") ?? "");
  const grantEmail = arg("--grant");
  if (grantEmail) await grantAdmin(grantEmail);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
