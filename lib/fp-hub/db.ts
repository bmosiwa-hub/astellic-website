/**
 * The FP Financing Hub's own database, separate from the website's.
 *
 *   FP_HUB_DATABASE_URL   the hub's Postgres database. Required.
 *
 * Everything the hub stores lives here: hub data, hub-only accounts, their
 * sign-in records (LoginEvent, LoginAttempt) and the hub's audit trail. The
 * website's DATABASE_URL is never used by hub code, so the hub can't read or
 * change other projects' data, and the website never depends on hub tables.
 *
 * The client is created on first use, so a build without the variable still
 * succeeds; the first hub request then fails with a clear message.
 */
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

export function fpDatabaseUrl(): string {
  const url = process.env.FP_HUB_DATABASE_URL?.trim().replace(/^["']|["']$/g, "");
  if (!url) throw new Error("FP_HUB_DATABASE_URL is not set: the FP Financing Hub has no database configured.");
  if (url === process.env.DATABASE_URL?.trim()) {
    throw new Error("FP_HUB_DATABASE_URL must point to the hub's own database, not the website's DATABASE_URL.");
  }
  return url;
}

const globalForFp = globalThis as unknown as { fpDb?: PrismaClient };

function client(): PrismaClient {
  if (!globalForFp.fpDb) {
    globalForFp.fpDb = new PrismaClient({ adapter: new PrismaPg({ connectionString: fpDatabaseUrl() }), log: ["error"] });
  }
  return globalForFp.fpDb;
}

/** Use exactly like the website's `prisma`, but every query goes to the hub database. */
export const fpDb: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const c = client();
    const value = Reflect.get(c, prop, c);
    return typeof value === "function" ? value.bind(c) : value;
  },
});
