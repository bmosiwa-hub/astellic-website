/** Used by scripts/fp-hub/update-db.ts: which statements of a schema difference could lose data. */
export function destructive(sql: string): string[] {
  return sql
    .split(/;\s*\n/)
    .map((s) => s.replace(/^\s*--.*$/gm, "").trim())
    .filter((s) => /\bDROP\b|\bRENAME\b|\bTRUNCATE\b|\bDELETE FROM\b|ALTER COLUMN .* TYPE\b|SET NOT NULL/i.test(s) && !/^DROP INDEX/i.test(s));
}

/** Reads a pasted live hub connection string; refuses masked values, the local test database and the website's database. */
export function liveHubUrl(pasted: string, localHub?: string, website?: string): string {
  const url = /postgres(?:ql)?:\/\/[^\s"']+/.exec(pasted)?.[0];
  if (!url) throw new Error("That isn't a connection string: it should start with postgresql://. Nothing was changed.");
  if (url.includes("***")) throw new Error("The password in that connection string is hidden (***). Click Show secret first, then copy it again. Nothing was changed.");
  const place = (u?: string) => {
    try {
      const p = new URL(u!.trim());
      return p.hostname.replace("-pooler", "") + p.pathname;
    } catch {
      return null;
    }
  };
  if (!place(url)) throw new Error("That connection string is incomplete. Copy it again. Nothing was changed.");
  if (place(url) === place(localHub)) throw new Error("That is the local test database, not the live hub database. Nothing was changed.");
  if (place(url) === place(website)) throw new Error("That is the website's database, not the hub's. Nothing was changed.");
  return url;
}
