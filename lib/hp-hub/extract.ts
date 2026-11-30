/**
 * Automatic metadata extraction for uploaded documents (no AI, no extra
 * packages). Reads what the file itself says:
 *
 *  - PDF: the Info dictionary and XMP metadata (title, author, subject,
 *    keywords, dates) and, where the PDF stores real text, the text of its
 *    first pages (Flate-compressed content streams, literal-string text).
 *    Scanned PDFs and PDFs whose fonts store glyph codes only give no text.
 *  - Word (.docx): docProps/core.xml and the body text of word/document.xml.
 *
 * deriveMetadata() then turns that into suggested catalogue fields: title,
 * year and period, country, publisher, authors, type, themes, keywords,
 * description and language. Everything is a suggestion for a human to check.
 */
import { inflateRawSync, inflateSync } from "zlib";

export interface RawExtract {
  title?: string;
  author?: string;
  subject?: string;
  keywords?: string;
  created?: string; // any date-like string
  text: string;
}

const MAX_TEXT = 20_000;

// ── PDF ──────────────────────────────────────────────────────────────────────

/** Decodes a PDF string: literal "(...)" with escapes, or hex "<...>" incl. UTF-16BE. */
export function decodePdfString(raw: string): string {
  if (raw.startsWith("<")) {
    const hex = raw.slice(1, -1).replace(/\s+/g, "");
    const bytes = Buffer.from(hex.length % 2 ? `${hex}0` : hex, "hex");
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return utf16be(bytes.subarray(2));
    return bytes.toString("latin1");
  }
  const inner = raw.slice(1, -1);
  let out = "";
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    const n = inner[++i];
    if (n === undefined) break;
    if (n === "n") out += "\n";
    else if (n === "r") out += "\r";
    else if (n === "t") out += "\t";
    else if (n === "b" || n === "f") out += "";
    else if (n === "\r" || n === "\n") {
      if (n === "\r" && inner[i + 1] === "\n") i++;
    } else if (/[0-7]/.test(n)) {
      let oct = n;
      while (oct.length < 3 && /[0-7]/.test(inner[i + 1] ?? "")) oct += inner[++i];
      out += String.fromCharCode(parseInt(oct, 8));
    } else out += n;
  }
  const bytes = Buffer.from(out, "latin1");
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return utf16be(bytes.subarray(2));
  return out;
}

function utf16be(b: Buffer): string {
  const swapped = Buffer.alloc(b.length - (b.length % 2));
  for (let i = 0; i + 1 < b.length; i += 2) {
    swapped[i] = b[i + 1];
    swapped[i + 1] = b[i];
  }
  return swapped.toString("utf16le");
}

/** Reads a balanced literal string starting at s[start] === "(". */
function readLiteral(s: string, start: number): { value: string; end: number } | null {
  let depth = 0;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (c === "\\") {
      i++;
      continue;
    }
    if (c === "(") depth++;
    else if (c === ")") {
      depth--;
      if (depth === 0) return { value: s.slice(start, i + 1), end: i + 1 };
    }
  }
  return null;
}

function infoField(src: string, key: string): string | undefined {
  const re = new RegExp(`/${key}\\s*(\\(|<(?!<))`, "g");
  let m: RegExpExecArray | null;
  let best: string | undefined;
  while ((m = re.exec(src))) {
    const at = m.index + m[0].length - 1;
    let raw: string | undefined;
    if (src[at] === "(") raw = readLiteral(src, at)?.value;
    else {
      const close = src.indexOf(">", at);
      if (close > at) raw = src.slice(at, close + 1);
    }
    if (raw) {
      const v = clean(decodePdfString(raw));
      if (v) best = v;
    }
  }
  return best;
}

function xmpField(src: string, tag: string): string | undefined {
  const block = src.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
  if (!block) return undefined;
  const li = block[1].match(/<rdf:li[^>]*>([\s\S]*?)<\/rdf:li>/);
  return clean(decodeXml((li ? li[1] : block[1]).replace(/<[^>]+>/g, " ")));
}

/**
 * Pulls text from a content stream: literal strings shown with Tj, TJ, ' and ".
 * Tracks the text position so a new line starts only when the baseline moves
 * (pieces of one line, e.g. "202" + "3", are joined).
 */
function pdfStreamText(content: string): string {
  let out = "";
  let y = 0;
  let lineY: number | null = null;
  const show = (s: string) => {
    if (!s) return;
    if (lineY !== null && Math.abs(y - lineY) > 1) out += "\n";
    else if (lineY !== null && out && !/\s$/.test(out) && /^\s/.test(s) === false && /[a-z0-9]$/i.test(out) && /^[A-Z]/.test(s) && /[a-z]$/.test(out)) out += " ";
    lineY = y;
    out += s;
  };
  const re =
    /\[((?:[^\]\\]|\\.)*)\]\s*TJ|(\((?:[^()\\]|\\.|\((?:[^()\\]|\\.)*\))*\))\s*(Tj|'|")|(-?[\d.]+)\s+(-?[\d.]+)\s+(Td|TD)\b|(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+Tm\b|\b(T\*|BT)\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content))) {
    if (m[1] !== undefined) {
      let line = "";
      const lit = /\((?:[^()\\]|\\.|\((?:[^()\\]|\\.)*\))*\)|(-?\d+(?:\.\d+)?)/g;
      let x: RegExpExecArray | null;
      while ((x = lit.exec(m[1]))) {
        if (x[1] !== undefined) {
          if (Number(x[1]) < -180) line += " "; // large negative kerning = word gap
        } else line += decodePdfString(x[0]);
      }
      show(line);
    } else if (m[2] !== undefined) {
      if (m[3] !== "Tj") y -= 1000; // ' and " move to the next line first
      show(decodePdfString(m[2]));
    } else if (m[6]) y += Number(m[5]) || 0;
    else if (m[13] === undefined && m[12] !== undefined) y = Number(m[12]) || 0;
    else if (m[13] === "T*") y -= 1000;
    else if (m[13] === "BT") y = 0; // BT resets the text matrix; positions that follow are absolute
  }
  return out;
}

function inflateStream(bytes: Buffer): string | null {
  try {
    return inflateSync(bytes).toString("latin1");
  } catch {
    try {
      // Some writers leave a stray EOL before "endstream".
      return inflateSync(bytes.subarray(0, Math.max(0, bytes.length - 2))).toString("latin1");
    } catch {
      return null;
    }
  }
}

/** Objects packed inside a compressed object stream (/Type /ObjStm). */
function objStmObjects(dict: string, content: string, into: Map<string, string>) {
  const n = Number(dict.match(/\/N\s+(\d+)/)?.[1] ?? 0);
  const first = Number(dict.match(/\/First\s+(\d+)/)?.[1] ?? 0);
  if (!n || !first) return;
  const nums = content.slice(0, first).trim().split(/\s+/).map(Number);
  for (let i = 0; i < n && i * 2 + 1 < nums.length; i++) {
    const start = first + nums[i * 2 + 1];
    const end = i + 1 < n ? first + nums[(i + 1) * 2 + 1] : content.length;
    into.set(String(nums[i * 2]), content.slice(start, end));
  }
}

export function extractPdf(buf: Buffer, maxText = MAX_TEXT): RawExtract {
  const src = buf.toString("latin1");
  const packed = new Map<string, string>();
  let xmp = "";
  let text = "";

  const streamRe = /<<((?:(?!stream)[\s\S]){0,1500}?)>>\s*stream\r?\n/g;
  let m: RegExpExecArray | null;
  let contentStreams = 0;
  while ((m = streamRe.exec(src))) {
    const dict = m[1];
    const start = m.index + m[0].length;
    const end = src.indexOf("endstream", start);
    if (end < 0) break;
    streamRe.lastIndex = end;
    if (/\/Subtype\s*\/Image|\/Type\s*\/XRef/.test(dict)) continue;
    const isObjStm = /\/Type\s*\/ObjStm/.test(dict);
    const isMeta = /\/Type\s*\/Metadata/.test(dict);
    if (!isObjStm && !isMeta && (text.length >= maxText || contentStreams >= Math.max(300, maxText / 60))) continue;
    const bytes = buf.subarray(start, end);
    const content = /\/FlateDecode/.test(dict) ? inflateStream(bytes) : /\/Filter/.test(dict) ? null : bytes.toString("latin1");
    if (!content) continue;
    if (isObjStm) objStmObjects(dict, content, packed);
    else if (isMeta) xmp += Buffer.from(content, "latin1").toString("utf8");
    else if (/\b(Tj|TJ)\b/.test(content)) {
      contentStreams++;
      text += `${pdfStreamText(content)}\n`;
    }
  }
  if (!xmp) {
    const x = src.match(/<x:xmpmeta[\s\S]*?<\/x:xmpmeta>/);
    if (x) xmp = Buffer.from(x[0], "latin1").toString("utf8");
  }

  // The document Info dictionary: follow the trailer's /Info reference.
  let info = "";
  const refs = [...src.matchAll(/\/Info\s+(\d+)\s+(\d+)\s+R/g)];
  const ref = refs[refs.length - 1];
  if (ref) {
    const objs = [...src.matchAll(new RegExp(`(?:^|[^0-9])${ref[1]}\\s+${ref[2]}\\s+obj([\\s\\S]*?)endobj`, "g"))];
    info = objs.length ? objs[objs.length - 1][1] : (packed.get(ref[1]) ?? "");
  }
  if (!info) {
    // No trailer reference found: fall back to a dictionary that looks like Info.
    const cand = [src, ...packed.values()].join("\n").match(/<<(?:(?!<<|>>)[\s\S])*?\/(?:Producer|CreationDate)(?:(?!<<|>>)[\s\S])*?>>/g);
    info = cand ? cand[cand.length - 1] : "";
  }

  return {
    title: xmpField(xmp, "dc:title") ?? infoField(info, "Title"),
    author: xmpField(xmp, "dc:creator") ?? infoField(info, "Author"),
    subject: xmpField(xmp, "dc:description") ?? infoField(info, "Subject"),
    keywords: infoField(info, "Keywords") ?? xmpField(xmp, "pdf:Keywords"),
    created: xmpField(xmp, "xmp:CreateDate") ?? infoField(info, "CreationDate"),
    text: tidyText(text).slice(0, maxText),
  };
}

// ── DOCX (zip) ───────────────────────────────────────────────────────────────

/** Minimal zip reader: returns the named entries' contents (stored or deflated). */
export function readZipEntries(buf: Buffer, wanted: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66_000); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return out;
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count && p + 46 <= buf.length; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString("utf8");
    p += 46 + nameLen + extraLen + commentLen;
    if (!wanted.includes(name)) continue;
    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const data = buf.subarray(dataStart, dataStart + compSize);
    try {
      out[name] = (method === 8 ? inflateRawSync(data) : data).toString("utf8");
    } catch {
      /* unreadable entry */
    }
  }
  return out;
}

export function extractDocx(buf: Buffer, maxText = MAX_TEXT): RawExtract {
  const files = readZipEntries(buf, ["docProps/core.xml", "word/document.xml"]);
  const core = files["docProps/core.xml"] ?? "";
  const tag = (t: string) => {
    const m = core.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`));
    return m ? clean(decodeXml(m[1])) : undefined;
  };
  const body = (files["word/document.xml"] ?? "")
    .replace(/<w:tab\/>/g, " ")
    .replace(/<\/w:p>/g, "\n")
    .replace(/<[^>]+>/g, "");
  return {
    title: tag("dc:title"),
    author: tag("dc:creator"),
    subject: tag("dc:subject") ?? tag("dc:description"),
    keywords: tag("cp:keywords"),
    created: tag("dcterms:created"),
    text: tidyText(decodeXml(body)).slice(0, maxText),
  };
}

export function extractRaw(buf: Buffer, mime: string, maxText = MAX_TEXT): RawExtract {
  try {
    if (mime === "application/pdf") return extractPdf(buf, maxText);
    if (mime.includes("wordprocessingml")) return extractDocx(buf, maxText);
  } catch (err) {
    console.error("[hp-hub/extract] failed", err);
  }
  return { text: "" };
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&amp;/g, "&");
}

function clean(s: string | undefined): string | undefined {
  if (!s) return undefined;
  // eslint-disable-next-line no-control-regex
  const v = s.replace(/[\u0000-\u0008\u000b-\u001f]/g, " ").replace(/\s+/g, " ").trim();
  return v || undefined;
}

function tidyText(s: string): string {
  return (
    s
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " ")
      .replace(/[ \t]+/g, " ")
      .replace(/ *\n */g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  );
}

/** Share of characters that are letters/spaces: low values mean garbled text. */
export function readability(s: string): number {
  if (!s) return 0;
  const ok = s.match(/[\p{L}\s.,;:'’()\-–0-9]/gu)?.length ?? 0;
  return ok / s.length;
}
