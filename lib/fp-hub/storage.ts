/**
 * FP Hub file storage (Vercel Blob, private). Browsers upload directly with a
 * short-lived token from /api/fp-hub/upload; the server then re-checks the
 * file before a document record points at it. Downloads always stream through
 * /api/fp-hub/file, which checks the member's country access. Blob URLs are
 * never sent to browsers.
 *
 * Environment:
 *   FP_HUB_BLOB_TOKEN    dedicated PRIVATE store. Required in production, where
 *                        uploads are refused without it so confidential files never
 *                        land in the website's shared store. Elsewhere it falls back
 *                        to BLOB_READ_WRITE_TOKEN.
 */
import { createHash } from "crypto";
import { get, head } from "@vercel/blob";
import { signatureMatches } from "./files";

export const PROVIDER = "vercel-blob";

export function fpBlobToken(): string | undefined {
  const shared = process.env.VERCEL_ENV === "production" ? "" : process.env.BLOB_READ_WRITE_TOKEN;
  // Vercel names the token FP_HUB_BLOB_TOKEN_READ_WRITE_TOKEN when the store is connected with prefix FP_HUB_BLOB_TOKEN.
  const raw = process.env.FP_HUB_BLOB_TOKEN || process.env.FP_HUB_BLOB_TOKEN_READ_WRITE_TOKEN || shared || "";
  return raw.trim().replace(/^["']|["']$/g, "") || undefined;
}

function envSegment(): string {
  return process.env.VERCEL_ENV === "production" ? "prod" : process.env.VERCEL_ENV === "preview" ? "preview" : "dev";
}

export function fpUploadPrefix(): string {
  return `fp-hub/${envSegment()}/documents/`;
}

export interface VerifiedFile {
  path: string;
  size: number;
  sha256: string;
  buffer: Buffer;
}

/**
 * Confirms a browser-reported upload exists in our store under the FP prefix,
 * is within the limit and has the right signature. Returns the bytes for
 * hashing and text extraction.
 */
export async function verifyAndRead(url: string, mime: string, maxBytes: number): Promise<{ ok: true; file: VerifiedFile } | { ok: false; error: string }> {
  const token = fpBlobToken();
  if (!token) return { ok: false, error: "File storage is not configured." };
  try {
    const meta = await head(url, { token });
    if (!meta.pathname.startsWith(fpUploadPrefix())) return { ok: false, error: "The upload is not in the expected location." };
    if (meta.size > maxBytes) return { ok: false, error: "The file is too large." };
    const res = await get(url, { access: "private", token, useCache: false });
    if (!res || res.statusCode !== 200) return { ok: false, error: "The uploaded file could not be read." };
    const chunks: Uint8Array[] = [];
    const reader = res.stream.getReader();
    let size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false, error: "The file is too large." };
      }
      chunks.push(value);
    }
    const buffer = Buffer.concat(chunks);
    if (!signatureMatches(mime, buffer.subarray(0, 4096))) {
      return { ok: false, error: "The file's contents don't match its type, so it was rejected." };
    }
    return { ok: true, file: { path: meta.url, size: buffer.length, sha256: createHash("sha256").update(buffer).digest("hex"), buffer } };
  } catch (err) {
    console.error("[fp-hub/storage] verify failed", err);
    return { ok: false, error: "The uploaded file could not be verified. Please try again." };
  }
}

export async function openStored(path: string): Promise<{ stream: ReadableStream<Uint8Array>; size: number; contentType: string } | null> {
  const token = fpBlobToken();
  if (!token) return null;
  const res = await get(path, { access: "private", token });
  if (!res || res.statusCode !== 200) return null;
  return { stream: res.stream, size: res.blob.size, contentType: res.blob.contentType };
}

export async function readStored(path: string, limit: number): Promise<Buffer | null> {
  const f = await openStored(path);
  if (!f || f.size > limit) {
    await f?.stream.cancel().catch(() => {});
    return null;
  }
  return Buffer.from(await new Response(f.stream).arrayBuffer());
}
