/**
 * Sets up a new, EMPTY database for the FP Financing Hub (FP_HUB_DATABASE_URL).
 *
 *   npx tsx scripts/fp-hub/setup-db.ts            create everything (empty database only)
 *   npx tsx scripts/fp-hub/setup-db.ts --check    report what's there, change nothing
 *
 * Creates the tables from prisma/schema.prisma (the full schema, so hub
 * accounts, sign-in records and audit events have their tables too; only hub
 * tables ever get rows), then the hub's database rules in
 * prisma/fp-hub-db/rules.sql (append-only history, locked approved figures and
 * final reports, checks). All in one transaction: on any error nothing is kept.
 *
 * It refuses to run against a database that already has tables, and against
 * the website's DATABASE_URL, so it can't alter other projects' data.
 * Next: npm run fp-hub:seed (workspaces, reference lists, first administrator).
 */
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { Client } from "pg";

// Local runs read .env.local; on a server the variables are already set.
if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const CHECK_ONLY = process.argv.includes("--check");

async function main() {
  const url = process.env.FP_HUB_DATABASE_URL?.trim().replace(/^["']|["']$/g, "");
  if (!url) throw new Error("FP_HUB_DATABASE_URL is not set.");
  if (url === process.env.DATABASE_URL?.trim()) throw new Error("FP_HUB_DATABASE_URL is the website's database. The hub needs its own.");
  if (!/^postgres(ql)?:\/\//.test(url)) {
    throw new Error(
      `FP_HUB_DATABASE_URL must start with postgresql:// (it starts with "${url.slice(0, 12)}..."). ` +
        "Copy only the connection string itself: not the DATABASE_URL= label, quotes, or a psql command.",
    );
  }
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    throw new Error("FP_HUB_DATABASE_URL is not a valid connection string. Copy it again from the database's page.");
  }
  console.log(`Hub database: ${target.hostname}${target.pathname}`);

  const db = new Client({ connectionString: url });
  await db.connect();
  try {
    const state = async () => {
      const q = async (sql: string) => Number((await db.query(sql)).rows[0].n);
      return {
        tables: await q(`SELECT count(*) n FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`),
        hubTables: await q(`SELECT count(*) n FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'Fp%'`),
        hubTriggers: await q(`SELECT count(*) n FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid WHERE NOT t.tgisinternal AND c.relname LIKE 'Fp%'`),
        hubChecks: await q(`SELECT count(*) n FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid WHERE k.contype = 'c' AND c.relname LIKE 'Fp%'`),
      };
    };

    const before = await state();
    if (CHECK_ONLY) {
      console.log(before);
      return;
    }
    if (before.tables > 0) {
      console.log(before);
      throw new Error(`The database already has ${before.tables} tables; setup only runs on an empty database. Nothing was changed.`);
    }

    console.log("Generating tables from prisma/schema.prisma ...");
    const schemaSql = execSync("npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script", {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "inherit"],
    });
    if (!/CREATE TABLE/.test(schemaSql)) throw new Error("Prisma produced no table definitions.");
    const rules = readFileSync("prisma/fp-hub-db/rules.sql", "utf8");

    console.log("Creating tables and hub rules (one transaction) ...");
    await db.query("BEGIN");
    try {
      await db.query(schemaSql);
      await db.query(rules);
      await db.query("COMMIT");
    } catch (e) {
      await db.query("ROLLBACK");
      throw e;
    }
    const after = await state();
    console.log(after);
    console.log("Done. Next: npm run fp-hub:seed -- --create-admin <email> --name \"<full name>\"");
  } finally {
    await db.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
