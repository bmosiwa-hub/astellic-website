/**
 * FP Financing Hub seed. Safe to run repeatedly: it only creates what is
 * missing and never overwrites anything an analyst has edited.
 *
 *   npm run fp-hub:seed                        6 workspaces + reference lists
 *   npm run fp-hub:seed -- --grant you@x.com   also make that existing user an FP Hub Administrator
 *
 * It creates no financial figures, documents or indicator values.
 */
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { INITIAL_WORKSPACES, ROADMAP_CRITERIA, WORKSPACE_SECTIONS } from "../lib/fp-hub/constants";
import { SEED_COMMODITIES, SEED_INDICATORS, SEED_MECHANISMS, SEED_SOURCES } from "../lib/fp-hub/reference-data";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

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

async function grantAdmin(email: string) {
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!user) throw new Error(`No user with email ${email}. Create the account first.`);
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
  const gi = args.indexOf("--grant");
  if (gi >= 0 && args[gi + 1]) await grantAdmin(args[gi + 1]);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
