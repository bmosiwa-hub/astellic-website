import { createHash, timingSafeEqual } from "node:crypto";

const HASH = /^[0-9a-f]{64}$/;

/** The server knows only the key's SHA-256, so neither Vercel nor the code ever holds the key. */
export function assistantConfigured(): boolean {
  return HASH.test(process.env.FP_HUB_ASSISTANT_KEY_SHA256?.trim() ?? "");
}

/** "Authorization: Bearer <key>" from the scheduled task. Without the hash set, everything is refused. */
export function assistantAuthorised(authorization: string | null): boolean {
  const expected = process.env.FP_HUB_ASSISTANT_KEY_SHA256?.trim() ?? "";
  const key = /^Bearer (\S{32,200})$/.exec(authorization ?? "")?.[1];
  if (!key || !HASH.test(expected)) return false;
  return timingSafeEqual(createHash("sha256").update(key).digest(), Buffer.from(expected, "hex"));
}
