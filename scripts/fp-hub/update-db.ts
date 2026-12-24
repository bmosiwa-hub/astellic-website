/**
 * Brings an existing FP Financing Hub database (FP_HUB_DATABASE_URL) up to
 * date with prisma/schema.prisma after a code change adds tables or columns.
 *
 *   npx tsx scripts/fp-hub/update-db.ts            show what would change, change nothing
 *   npx tsx scripts/fp-hub/update-db.ts --apply    apply it (one transaction)
 *   npm run fp-hub:update-live                     ask for the live connection string (hidden), then apply
 *
 * Without --live it uses FP_HUB_DATABASE_URL, which .env.local sets to the LOCAL test database.
 *
 * Only additions are applied. If the difference would drop or rename anything
 * (a table, column, constraint or type value), it stops and changes nothing,
 * so data can't be lost by accident. The hub's hand-written rules (triggers and
 * checks in prisma/fp-hub-db/rules.sql) are not part of the comparison and are
 * left as they are. Refuses the website's DATABASE_URL.
 */
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { Client } from "pg";
import { destructive, liveHubUrl } from "../../lib/fp-hub/db-diff";

if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const APPLY = process.argv.includes("--apply");
const LIVE = process.argv.includes("--live");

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

async function main() {
  const url = LIVE
    ? liveHubUrl(await askHidden("Paste the LIVE hub connection string (it stays hidden), then press Enter: "), process.env.FP_HUB_DATABASE_URL, process.env.DATABASE_URL)
    : process.env.FP_HUB_DATABASE_URL?.trim().replace(/^["']|["']$/g, "");
  if (!url) throw new Error("FP_HUB_DATABASE_URL is not set.");
  if (url === process.env.DATABASE_URL?.trim()) throw new Error("FP_HUB_DATABASE_URL is the website's database. The hub needs its own.");
  if (!/^postgres(ql)?:\/\//.test(url)) throw new Error(`FP_HUB_DATABASE_URL must start with postgresql:// (it starts with "${url.slice(0, 12)}...").`);
  const target = new URL(url);
  console.log(`Hub database: ${target.hostname}${target.pathname}`);

  const db = new Client({ connectionString: url });
  await db.connect();
  try {
    const hubTables = Number((await db.query(`SELECT count(*) n FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'Fp%'`)).rows[0].n);
    if (hubTables === 0) throw new Error("This database has no hub tables. For a new database use: npm run fp-hub:setup-db");

    console.log("Comparing the database with prisma/schema.prisma ...");
    // prisma.config.ts reads DATABASE_URL; point it at the hub for this one command only.
    const sql = execSync("npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script", {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "inherit"],
      env: { ...process.env, DATABASE_URL: url },
    });
    const body = sql.replace(/^\s*--.*$/gm, "").trim();
    if (!body || /^-- This is an empty migration/m.test(sql)) {
      console.log("Already up to date. Nothing to do.");
      return;
    }
    const risky = destructive(sql);
    if (risky.length) {
      console.log(risky.join(";\n\n"));
      throw new Error(`The update would remove or change existing data (${risky.length} statement(s) above). Nothing was changed. Ask a developer to review.`);
    }
    const created = [...sql.matchAll(/CREATE TABLE "(\w+)"/g)].map((m) => m[1]);
    const altered = [...new Set([...sql.matchAll(/ALTER TABLE "(\w+)" ADD COLUMN/g)].map((m) => m[1]))];
    const types = [...sql.matchAll(/CREATE TYPE "(\w+)"/g)].map((m) => m[1]);
    console.log(`New tables: ${created.join(", ") || "none"}`);
    console.log(`New columns on: ${altered.join(", ") || "none"}`);
    console.log(`New types: ${types.join(", ") || "none"}`);
    if (!APPLY) {
      console.log('\nNothing changed yet. To apply: npm run fp-hub:update-db -- --apply');
      return;
    }
    await db.query("BEGIN");
    try {
      await db.query(sql);
      // Documents already accepted from the review list were vetted by that decision.
      if (/ADD COLUMN\s+"vettedAt"/.test(sql)) {
        const r = await db.query(`UPDATE "FpSourceDocument" d SET "vettedAt" = COALESCE(c."decidedAt", now()), "vettedById" = c."decidedById" FROM "FpCandidate" c WHERE c."documentId" = d.id AND c."status" = 'ACCEPTED' AND d."publicListed" AND NOT d."confidential"`);
        console.log(`Already accepted documents marked as vetted: ${r.rowCount}`);
      }
      await db.query("COMMIT");
    } catch (e) {
      await db.query("ROLLBACK");
      throw e;
    }
    console.log("Done. The hub database is up to date.");
  } finally {
    await db.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
