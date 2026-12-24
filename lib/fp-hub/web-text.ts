/**
 * Reads the text of a public web page or online PDF so it can be searched,
 * extracted and asked about like an uploaded file. Server-only.
 *
 * Safety: only http(s); the host must resolve to public addresses (no
 * localhost, private or link-local networks); at most 25 MB; 25 s; redirects
 * are followed manually and re-checked. Only the URL the user gave is fetched.
 */
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { extractText, type Segment } from "./extract";

const MAX_BYTES = 25 * 1024 * 1024;
const TIMEOUT_MS = 25_000;

export interface LinkText {
  segments: Segment[];
  warnings: string[];
  /** What was read: "pdf" or "web page". */
  kind: "pdf" | "page";
  finalUrl: string;
  /** Page <title> when the link was a web page. */
  title: string | null;
}

export class LinkReadError extends Error {}
/** The address itself is unusable: no such website, or not a public one. */
class BadAddressError extends LinkReadError {}

function privateAddress(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v === "::1" || v === "::") return true;
    if (v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80")) return true;
    const mapped = /::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v);
    return mapped ? privateAddress(mapped[1]) : false;
  }
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
  );
}

async function checkHost(url: URL): Promise<void> {
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new BadAddressError("Only http:// and https:// links can be read.");
  if (url.username || url.password) throw new BadAddressError("Links with a user name or password can't be read.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (/^localhost$|\.local$|\.internal$/i.test(host)) throw new BadAddressError("That address is not a public website.");
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (!addrs.length) throw new BadAddressError(`Couldn't find the website ${host}.`);
  if (addrs.some((a) => privateAddress(a.address))) throw new BadAddressError("That address is not a public website.");
}

async function fetchChecked(raw: string, timeoutMs = TIMEOUT_MS): Promise<{ res: Response; url: string }> {
  let url = new URL(raw);
  for (let hop = 0; hop < 6; hop++) {
    await checkHost(url);
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
      headers: { "User-Agent": "Mozilla/5.0 (compatible; AstellicEvidenceReader/1.0)", Accept: "text/html,application/pdf;q=0.9,*/*;q=0.5" },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location")!, url);
      continue;
    }
    return { res, url: url.toString() };
  }
  throw new LinkReadError("The link redirects too many times.");
}

async function readBody(res: Response): Promise<Buffer> {
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > MAX_BYTES) throw new LinkReadError("The file at that link is larger than 25 MB. Download it and upload the file instead.");
  const reader = res.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new LinkReadError("The file at that link is larger than 25 MB. Download it and upload the file instead.");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…" };

function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/**
 * Plain text from HTML, split into sections of about 6,000 characters labelled
 * "Section 1", "Section 2"… so quotes can be located. Pure; unit-tested.
 */
export function htmlToSegments(html: string): { title: string | null; segments: Segment[] } {
  const title = decode(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "").replace(/\s+/g, " ").trim() || null;
  const body = /<main[\s\S]*?<\/main>/i.exec(html)?.[0] ?? /<article[\s\S]*?<\/article>/i.exec(html)?.[0] ?? html;
  const text = decode(
    body
      .replace(/<(script|style|noscript|svg|template|iframe|head)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<(nav|footer|header|form|aside)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(br|hr)\b[^>]*>/gi, "\n")
      .replace(/<\/(p|div|li|tr|h[1-6]|section|article|table|blockquote|pre|dd|dt)>/gi, "\n")
      .replace(/<(td|th)\b[^>]*>/gi, " | ")
      .replace(/<[^>]+>/g, " "),
  )
    .split("\n")
    .map((l) => l.replace(/[ \t\u00a0]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
  const segments: Segment[] = [];
  let buf = "";
  for (const line of text.split("\n")) {
    if (buf && buf.length + line.length > 6000) {
      segments.push({ locatorType: "SECTION", locator: `Section ${segments.length + 1}`, text: buf });
      buf = "";
    }
    buf += (buf ? "\n" : "") + line;
  }
  if (buf) segments.push({ locatorType: "SECTION", locator: `Section ${segments.length + 1}`, text: buf });
  return { title, segments };
}

/** Fetches a public link (same safety checks) and returns its bytes and type. */
export async function fetchPublic(rawUrl: string, maxBytes = MAX_BYTES): Promise<{ buf: Buffer; type: string; finalUrl: string }> {
  let res: Response;
  let finalUrl: string;
  try {
    ({ res, url: finalUrl } = await fetchChecked(rawUrl));
  } catch (err) {
    if (err instanceof LinkReadError) throw err;
    if ((err as Error).name === "TimeoutError") throw new LinkReadError("The website took too long to respond.");
    throw new LinkReadError("Couldn't open that link.");
  }
  if (!res.ok) throw new LinkReadError(`The website answered with an error (${res.status}).`);
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > maxBytes) throw new LinkReadError("The file is too large.");
  const buf = await readBody(res);
  if (buf.length > maxBytes) throw new LinkReadError("The file is too large.");
  return { buf, type: (res.headers.get("content-type") ?? "").toLowerCase(), finalUrl };
}

/**
 * Whether a link leads anywhere. "missing": no such website or page, or not a
 * public address. "unclear": the site refused, failed or was too slow, which
 * official sites often do to automated visits.
 */
export async function linkStatus(rawUrl: string): Promise<"ok" | "missing" | "unclear"> {
  try {
    const { res } = await fetchChecked(rawUrl, 8_000);
    await res.body?.cancel().catch(() => {});
    return res.ok ? "ok" : res.status === 404 || res.status === 410 ? "missing" : "unclear";
  } catch (err) {
    return err instanceof BadAddressError ? "missing" : "unclear";
  }
}

/** The preview image a web page declares (og:image, twitter:image), as an absolute URL. */
export function pageImage(html: string, pageUrl: string): string | null {
  const head = html.slice(0, 200_000);
  const metas = [...head.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]);
  for (const key of ["og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src"]) {
    for (const tag of metas) {
      const name = /(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
      const content = /content\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
      if (name === key && content) {
        try {
          const u = new URL(decode(content.trim()), pageUrl);
          if (u.protocol === "https:" || u.protocol === "http:") return u.toString();
        } catch {
          /* ignore */
        }
      }
    }
  }
  return null;
}

/** Fetches a link and returns its text as segments (PDF pages, or web page sections). */
export async function readLinkText(rawUrl: string): Promise<LinkText> {
  let res: Response;
  let finalUrl: string;
  try {
    ({ res, url: finalUrl } = await fetchChecked(rawUrl));
  } catch (err) {
    if (err instanceof LinkReadError) throw err;
    if ((err as Error).name === "TimeoutError") throw new LinkReadError("The website took too long to respond.");
    throw new LinkReadError("Couldn't open that link.");
  }
  if (!res.ok) throw new LinkReadError(`The website answered with an error (${res.status}). It may need a sign-in, or the page has moved.`);
  const type = (res.headers.get("content-type") ?? "").toLowerCase();
  const buf = await readBody(res);
  const isPdf = type.includes("application/pdf") || buf.subarray(0, 5).toString("latin1") === "%PDF-";
  if (isPdf) {
    const ex = await extractText(buf, "application/pdf");
    return { segments: ex.segments, warnings: ex.warnings, kind: "pdf", finalUrl, title: null };
  }
  if (!type.includes("html") && !type.includes("text/plain") && type) throw new LinkReadError("That link is not a web page or PDF. Download the file and upload it instead.");
  const html = buf.toString("utf8");
  const { title, segments } = type.includes("text/plain") ? { title: null, segments: [{ locatorType: "SECTION" as const, locator: "Section 1", text: html.slice(0, 500_000) }] } : htmlToSegments(html);
  const warnings = segments.length ? [] : ["No readable text was found on that page. It may load its content with scripts."];
  return { segments, warnings, kind: "page", finalUrl, title };
}
