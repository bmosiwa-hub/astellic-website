/**
 * Sets a new password for a LIVE FP Financing Hub account and clears any lock.
 *
 *   npm run fp-hub:reset-password
 *
 * Asks for the live hub connection string and the new password in the terminal
 * (both hidden, never passed as arguments, never stored in a file). Refuses the
 * local test database and the website's database, so Astelfin and HP-Hub
 * accounts can't be touched.
 */
import { existsSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { Client } from "pg";
import { liveHubUrl } from "../../lib/fp-hub/db-diff";
import { askHidden } from "./ask-hidden";
import { hubAccounts, passwordProblem, resetPassword } from "./hub-accounts";

/** Only used to recognise and refuse the test and website databases. */
function localSetting(name: string): string | undefined {
  if (process.env[name]) return process.env[name];
  if (!existsSync(".env.local")) return undefined;
  const m = new RegExp(`^\\s*${name}\\s*=\\s*(.*)$`, "m").exec(readFileSync(".env.local", "utf8"));
  return m?.[1].trim().replace(/^["']|["']$/g, "");
}

async function ask(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

async function main() {
  const url = liveHubUrl(await askHidden("Paste the LIVE hub connection string (it stays hidden), then press Enter: "), localSetting("FP_HUB_DATABASE_URL"), localSetting("DATABASE_URL"));
  const target = new URL(url);
  console.log(`Hub database: ${target.hostname}${target.pathname}`);
  const db = new Client({ connectionString: url });
  await db.connect();
  try {
    const accounts = await hubAccounts(db);
    if (!accounts.length) throw new Error("This database has no active hub accounts. Nothing was changed.");
    console.log("\nHub accounts:");
    accounts.forEach((a, i) => console.log(`  ${i + 1}. ${a.email} (${a.name}, ${a.role}${a.locked ? ", LOCKED" : ""})`));
    const pick = await ask("\nNumber of the account to reset: ");
    const account = /^\d+$/.test(pick) ? accounts[Number(pick) - 1] : undefined;
    if (!account) throw new Error("That isn't a number from the list. Nothing was changed.");

    const password = await askHidden(`New password for ${account.email} (at least 12 characters, hidden): `);
    const problem = passwordProblem(password);
    if (problem) throw new Error(`${problem} Nothing was changed.`);
    if ((await askHidden("Type it again: ")) !== password) throw new Error("The passwords don't match. Nothing was changed.");

    await resetPassword(db, account, password);
    console.log(`Done. Sign in as ${account.email} at https://astellic.com/fp_financing_hub/portal/login`);
  } finally {
    await db.end();
  }
}

main().then(
  // The terminal prompt can keep the process open, so end it explicitly.
  () => process.exit(0),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
