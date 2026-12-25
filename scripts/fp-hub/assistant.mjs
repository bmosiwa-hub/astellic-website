/**
 * Connects the scheduled task in the Claude app to the FP Financing Hub.
 * Plain Node, no packages. The hub's side is lib/fp-hub/assistant.ts.
 *
 *   node scripts/fp-hub/assistant.mjs connect        once: makes the key and registers it with the live hub
 *   node scripts/fp-hub/assistant.mjs list           what needs doing
 *   node scripts/fp-hub/assistant.mjs get "<item>"   saves the evidence for one item to a file
 *   node scripts/fp-hub/assistant.mjs search         saves the brief for the weekly search to a file
 *   node scripts/fp-hub/assistant.mjs check <file>   checks a result, saves nothing
 *   node scripts/fp-hub/assistant.mjs send <file>    adds it to the hub as drafts or unvetted sources
 *   node scripts/fp-hub/assistant.mjs add-country "<name>" <ISO code>   lists a country, only when the owner asks
 *   node scripts/fp-hub/assistant.mjs nothing-new "<item>" [preparedAt]
 *
 * The key stays in ~/.fp-hub on this computer. Vercel gets only its SHA-256.
 * Local testing: FP_HUB_ASSISTANT_URL (localhost only) and FP_HUB_ASSISTANT_HOME.
 */
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const HOME = process.env.FP_HUB_ASSISTANT_HOME || join(homedir(), ".fp-hub");
const KEY_FILE = join(HOME, "key");
const WORK = join(HOME, "work");
const LIVE = "https://astellic.com";
const VAR = "FP_HUB_ASSISTANT_KEY_SHA256";

function base() {
  const u = process.env.FP_HUB_ASSISTANT_URL;
  if (!u) return LIVE;
  if (!/^http:\/\/localhost(:\d+)?$/.test(u)) throw new Error("FP_HUB_ASSISTANT_URL may only be a localhost address.");
  return u;
}

async function call(query, body) {
  if (!existsSync(KEY_FILE)) throw new Error("This computer isn't connected to the hub yet. Run: npm.cmd run fp-hub:connect-claude");
  const r = await fetch(`${base()}/api/fp-hub/assistant${query}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${readFileSync(KEY_FILE, "utf8").trim()}` },
    body,
    redirect: "error",
    signal: AbortSignal.timeout(130_000),
  });
  const text = await r.text();
  if (r.status === 401) throw new Error("The hub refused the key. It may not be registered, or the hub hasn't been deployed since.");
  if (!r.ok) throw new Error(r.headers.get("content-type")?.startsWith("text/plain") ? text : `The hub answered with error ${r.status}.`);
  return text;
}

function save(name, text) {
  mkdirSync(WORK, { recursive: true });
  const file = join(WORK, `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80)}.txt`);
  writeFileSync(file, text);
  console.log(`Saved: ${file}\nLines: ${text.split("\n").length}\nPut your result in: ${file.replace(/\.txt$/, ".json")}`);
}

function connect() {
  mkdirSync(HOME, { recursive: true });
  if (!existsSync(KEY_FILE)) writeFileSync(KEY_FILE, randomBytes(32).toString("base64url"), { mode: 0o600 });
  const hash = createHash("sha256").update(readFileSync(KEY_FILE, "utf8").trim()).digest("hex");
  console.log("Registering this computer with the live hub in Vercel ...");
  const r = spawnSync(`npx vercel env add ${VAR} --environment production --value ${hash} --force --yes`, { encoding: "utf8", shell: true });
  // The command can end normally without adding anything, so look for the result.
  const seen = spawnSync("npx vercel env ls production", { encoding: "utf8", shell: true });
  if (r.status !== 0 || !`${seen.stdout}${seen.stderr}`.includes(VAR)) {
    console.log(`Vercel didn't accept it automatically:\n${(r.stderr || r.stdout || "").trim().split("\n").slice(-4).join("\n")}\n`);
    console.log(`Add it by hand in Vercel, under Settings, Environment Variables, for Production:\n  Name:  ${VAR}\n  Value: ${hash}\n(This value is not a secret: the key itself stays on this computer.)`);
    process.exitCode = 1;
    return;
  }
  console.log("Done. This computer is registered. It takes effect at the next deployment.");
}

const [cmd, arg, extra] = process.argv.slice(2);
const need = (what) => {
  if (!arg) throw new Error(`Give ${what}.`);
  return arg;
};
const show = (text) => console.log(JSON.stringify(JSON.parse(text), null, 1));

try {
  if (cmd === "connect") connect();
  else if (cmd === "list") show(await call(""));
  else if (cmd === "get") save(need("the item"), await call(`?item=${encodeURIComponent(arg)}`));
  else if (cmd === "search") save("weekly-search", await call("?search=1"));
  else if (cmd === "check" || cmd === "send") show(await call(cmd === "send" ? "?save=1" : "", readFileSync(resolve(need("the file")), "utf8")));
  else if (cmd === "add-country") show(await call("?save=1", JSON.stringify({ fpHub: "country", name: need("the country's name"), isoCode: extra })));
  else if (cmd === "nothing-new") show(await call("?save=1", JSON.stringify({ fpHub: "nothing-new", item: need("the item"), preparedAt: extra })));
  else throw new Error("Use: connect, list, get, search, check, send, add-country or nothing-new.");
} catch (e) {
  console.error(e.cause?.code ? `Couldn't reach the hub (${e.cause.code}).` : e.message);
  process.exitCode = 1;
}
