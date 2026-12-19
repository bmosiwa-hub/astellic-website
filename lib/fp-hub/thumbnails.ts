/**
 * Cover images for documents found online (server-only): the first page of a
 * PDF, or the preview image a web page declares. Made on first request, kept
 * in the hub's private store, and served through hub routes (never as blob
 * links). When there is nothing to show, a designed cover is returned instead.
 */
import { put } from "@vercel/blob";
import { fpBlobToken, readStored } from "./storage";
import { fetchPublic, pageImage } from "./web-text";

const WIDTH = 360;
const IMAGE_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };

function envSegment(): string {
  return process.env.VERCEL_ENV === "production" ? "prod" : process.env.VERCEL_ENV === "preview" ? "preview" : "dev";
}

async function renderPdfFirstPage(data: Uint8Array): Promise<Buffer> {
  const pdfjs: typeof import("pdfjs-dist/legacy/build/pdf.mjs") = await import(/* webpackIgnore: true */ "pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data, disableFontFace: true, useSystemFonts: false }).promise;
  try {
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: WIDTH / base.width });
    // PDF.js creates a Node canvas (@napi-rs/canvas) through its own factory.
    const factory = (doc as unknown as { canvasFactory: { create(w: number, h: number): { canvas: { toBuffer(t: string, q?: number): Buffer }; context: unknown } } }).canvasFactory;
    const { canvas, context } = factory.create(Math.round(viewport.width), Math.round(viewport.height));
    (context as { fillStyle: string; fillRect(x: number, y: number, w: number, h: number): void }).fillStyle = "#ffffff";
    (context as { fillRect(x: number, y: number, w: number, h: number): void }).fillRect(0, 0, Math.round(viewport.width), Math.round(viewport.height));
    await page.render({ canvasContext: context as never, viewport, canvas: canvas as never }).promise;
    return canvas.toBuffer("image/jpeg", 80);
  } finally {
    await doc.cleanup().catch(() => {});
  }
}

/** Makes a cover image for a link. Returns null when there is nothing suitable. */
export async function makeThumbnail(url: string): Promise<{ buf: Buffer; contentType: string } | null> {
  const page = await fetchPublic(url);
  const isPdf = page.type.includes("application/pdf") || page.buf.subarray(0, 5).toString("latin1") === "%PDF-";
  if (isPdf) return { buf: await renderPdfFirstPage(new Uint8Array(page.buf)), contentType: "image/jpeg" };
  if (!page.type.includes("html")) return null;
  const img = pageImage(page.buf.toString("utf8"), page.finalUrl);
  if (!img) return null;
  const pic = await fetchPublic(img, 5 * 1024 * 1024);
  const type = pic.type.split(";")[0].trim();
  if (!IMAGE_TYPES[type]) return null;
  return { buf: pic.buf, contentType: type };
}

/** Makes and stores a cover. Returns the stored path and status (OK, NONE or FAILED). */
export async function storeThumbnail(key: string, url: string): Promise<{ path: string | null; status: "OK" | "NONE" | "FAILED" }> {
  const token = fpBlobToken();
  if (!token) return { path: null, status: "FAILED" };
  try {
    const t = await makeThumbnail(url);
    if (!t) return { path: null, status: "NONE" };
    const blob = await put(`fp-hub/${envSegment()}/thumbnails/${key}.${IMAGE_TYPES[t.contentType]}`, t.buf, {
      access: "private",
      token,
      contentType: t.contentType,
      addRandomSuffix: true,
    });
    return { path: blob.url, status: "OK" };
  } catch (err) {
    console.warn("[fp-hub/thumbnails] failed for", url, (err as Error).message);
    return { path: null, status: "FAILED" };
  }
}

export async function readThumbnail(path: string): Promise<{ buf: Buffer; contentType: string } | null> {
  const buf = await readStored(path, 6 * 1024 * 1024);
  if (!buf) return null;
  const ext = path.split("?")[0].split(".").pop()?.toLowerCase() ?? "jpg";
  const contentType = Object.entries(IMAGE_TYPES).find(([, e]) => e === ext)?.[0] ?? "image/jpeg";
  return { buf, contentType };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** A designed cover (SVG) with the title, when there is no image. */
export function placeholderCover(title: string, kind: string): string {
  const words = title.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > 22) {
      lines.push(cur.trim());
      cur = w;
    } else cur += " " + w;
    if (lines.length === 6) break;
  }
  if (cur.trim() && lines.length < 6) lines.push(cur.trim());
  const text = lines.map((l, i) => `<text x="24" y="${150 + i * 30}" font-family="Georgia, serif" font-size="22" font-weight="600" fill="#ffffff">${esc(l)}</text>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="480" viewBox="0 0 360 480"><rect width="360" height="480" fill="#0f2a44"/><text x="24" y="60" font-family="Arial, sans-serif" font-size="13" letter-spacing="2" font-weight="700" fill="#c9a24b">${esc(kind.toUpperCase().slice(0, 30))}</text>${text}</svg>`;
}
