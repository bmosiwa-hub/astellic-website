/** Used by scripts/fp-hub/update-db.ts: which statements of a schema difference could lose data. */
export function destructive(sql: string): string[] {
  return sql
    .split(/;\s*\n/)
    .map((s) => s.replace(/^\s*--.*$/gm, "").trim())
    .filter((s) => /\bDROP\b|\bRENAME\b|\bTRUNCATE\b|\bDELETE FROM\b|ALTER COLUMN .* TYPE\b|SET NOT NULL/i.test(s) && !/^DROP INDEX/i.test(s));
}
