/**
 * FP Hub text extraction with locators. Every piece of text keeps where it
 * came from, so evidence can cite "p. 34", "Sheet 'Recurrent', row 118",
 * "Slide 6" or "Table 3, row 4".
 *
 *   PDF          one segment per page (PDF.js, server-side). Pages with no
 *                text layer are reported (scanned images need OCR).
 *   Excel / CSV  one segment per sheet; every line starts with the
 *                spreadsheet row number. Numbers are the stored values, not
 *                the displayed (rounded) ones.
 *   Word (.docx) segments by heading; tables as "Table n, row m". Word has
 *                no fixed pages: page numbers must be read from the original.
 *   PowerPoint   one segment per slide, in presentation order.
 *   .doc / .ppt  old binary formats: stored, but no text is extracted.
 *
 * Nothing is interpreted here: this is a reading aid. Figures only become
 * evidence when a person records them against the original.
 */
import * as XLSX from "xlsx";
import { readZipEntries } from "@/lib/hp-hub/extract";

export type SegmentLocator = "PAGE" | "SHEET_CELL" | "SECTION" | "SLIDE" | "ROW";

export interface Segment {
  locatorType: SegmentLocator;
  locator: string;
  text: string;
}

export interface Extraction {
  segments: Segment[];
  warnings: string[];
}

/** Stored text is capped so one huge workbook can't bloat the database. */
export const MAX_STORED_CHARS = 3_000_000;
const MARK = /^<<<(PAGE|SHEET_CELL|SECTION|SLIDE|ROW)\|(.+)>>>$/;

export function serialize(segments: Segment[]): string {
  let out = "";
  for (const s of segments) {
    const block = `<<<${s.locatorType}|${s.locator.replace(/>>>|\n/g, " ")}>>>\n${s.text.trim()}\n`;
    if (out.length + block.length > MAX_STORED_CHARS) {
      out += `<<<SECTION|Truncated>>>\nText beyond ${MAX_STORED_CHARS.toLocaleString("en-GB")} characters was not stored. Use the original file.\n`;
      break;
    }
    out += block;
  }
  return out;
}

export function deserialize(text: string | null | undefined): Segment[] {
  if (!text) return [];
  const segs: Segment[] = [];
  let cur: Segment | null = null;
  for (const line of text.split("\n")) {
    const m = MARK.exec(line);
    if (m) {
      if (cur) segs.push(cur);
      cur = { locatorType: m[1] as SegmentLocator, locator: m[2], text: "" };
    } else if (cur) cur.text += (cur.text ? "\n" : "") + line;
  }
  if (cur) segs.push(cur);
  return segs.map((s) => ({ ...s, text: s.text.trimEnd() }));
}

// ── PDF ──────────────────────────────────────────────────────────────────────

export async function extractPdf(buf: Buffer): Promise<Extraction> {
  // Legacy build runs in Node. Loaded by Node at run time, not bundled: PDF.js
  // loads its own worker module, and a site-wide serverExternalPackages entry
  // would break HP-Hub's browser-side PDF.js. The files ship with the hub's
  // functions through next.config outputFileTracingIncludes.
  const pdfjs: typeof import("pdfjs-dist/legacy/build/pdf.mjs") = await import(/* webpackIgnore: true */ "pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: new Uint8Array(buf), disableFontFace: true, useSystemFonts: false });
  const doc = await task.promise;
  const segments: Segment[] = [];
  const empty: number[] = [];
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      let text = "";
      for (const it of tc.items) {
        if (!("str" in it)) continue;
        text += it.str + (it.hasEOL ? "\n" : "");
      }
      text = text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
      if (text.replace(/\s/g, "").length < 20) empty.push(i);
      segments.push({ locatorType: "PAGE", locator: `p. ${i}`, text });
      page.cleanup();
    }
  } finally {
    await task.destroy();
  }
  const warnings: string[] = [];
  if (empty.length === doc.numPages) warnings.push("No text layer found. This looks like a scanned PDF; figures must be read from the original (OCR is not yet available).");
  else if (empty.length) warnings.push(`${empty.length} page(s) have little or no text (${compactRanges(empty)}); they may be images or scans.`);
  warnings.push("Page references are the PDF's page positions (p. 1 = first page of the file), which can differ from the numbers printed on the pages. Check before citing.");
  return { segments, warnings };
}

export function compactRanges(nums: number[]): string {
  const out: string[] = [];
  for (let i = 0; i < nums.length; i++) {
    let j = i;
    while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1) j++;
    out.push(j > i ? `pp. ${nums[i]}–${nums[j]}` : `p. ${nums[i]}`);
    i = j;
  }
  return out.join(", ");
}

// ── Spreadsheets (xlsx, xls, csv) ────────────────────────────────────────────

function cellText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10);
  return String(v).replace(/\s+/g, " ").trim();
}

export function extractSheets(buf: Buffer, isCsv: boolean): Extraction {
  // CSV is read with raw:true so values like "00123" or "1/2" stay as written.
  const wb = XLSX.read(buf, isCsv ? { type: "buffer", raw: true, codepage: 65001 } : { type: "buffer", cellDates: true, cellFormula: false, cellHTML: false });
  const segments: Segment[] = [];
  const warnings: string[] = [];
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    if (!ws || !ws["!ref"]) continue;
    const range = XLSX.utils.decode_range(ws["!ref"]);
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, blankrows: true, defval: null });
    const lines: string[] = [];
    rows.forEach((row, i) => {
      const cells = (row as unknown[]).map(cellText);
      while (cells.length && !cells[cells.length - 1]) cells.pop();
      if (cells.length) lines.push(`Row ${range.s.r + i + 1}: ${cells.join(" | ")}`);
    });
    if (lines.length === 0) continue;
    if (ws["!merges"]?.length) warnings.push(`Sheet '${name}' has merged cells; a value may apply to more than one row or column.`);
    segments.push({ locatorType: isCsv ? "ROW" : "SHEET_CELL", locator: isCsv ? "CSV file" : `Sheet '${name}'`, text: lines.join("\n") });
  }
  if (!isCsv) warnings.push("Numbers are the stored cell values, which may be more precise than what the sheet displays. Hidden rows and sheets are included.");
  return { segments, warnings };
}

// ── Word (.docx) ─────────────────────────────────────────────────────────────

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");
}

/** Text of the w:t runs only (ignores field codes, deleted text, etc.), with tabs and breaks. */
function runText(xml: string): string {
  const withMarks = xml.replace(/<w:tab\/>/g, "<w:t>\t</w:t>").replace(/<w:br[^>]*\/>/g, "<w:t>\n</w:t>").replace(/<\/w:p>/g, "<w:t> </w:t></w:p>");
  const parts = [...withMarks.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map((m) => m[1]);
  return decodeXml(parts.join("")).trim();
}

export function extractDocx(buf: Buffer): Extraction {
  const xml = readZipEntries(buf, ["word/document.xml"])["word/document.xml"];
  if (!xml) return { segments: [], warnings: ["The Word file could not be read."] };
  const body = xml.slice(xml.indexOf("<w:body"));
  const segments: Segment[] = [];
  let heading = "Start of document";
  let buf2: string[] = [];
  let tableNo = 0;
  const flush = () => {
    const text = buf2.join("\n").trim();
    if (text) segments.push({ locatorType: "SECTION", locator: `Section: ${heading}`, text });
    buf2 = [];
  };
  // Top-level paragraphs and tables, in order.
  const re = /<w:tbl>[\s\S]*?<\/w:tbl>|<w:p[ >][\s\S]*?<\/w:p>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    const block = m[0];
    if (block.startsWith("<w:tbl>")) {
      tableNo++;
      const rows = block.match(/<w:tr[ >][\s\S]*?<\/w:tr>/g) ?? [];
      const lines = rows.map((r, i) => {
        const cells = (r.match(/<w:tc>[\s\S]*?<\/w:tc>/g) ?? []).map((c) => runText(c.replace(/<\/w:p>/g, " ")).replace(/\s+/g, " "));
        return `Table ${tableNo}, row ${i + 1}: ${cells.join(" | ")}`;
      });
      buf2.push(lines.join("\n"));
      continue;
    }
    const text = runText(block);
    if (!text) continue;
    const style = block.match(/<w:pStyle w:val="([^"]+)"/)?.[1] ?? "";
    if (/^(Heading|Title)\d*$/i.test(style) || /^heading\s?\d/i.test(style)) {
      flush();
      heading = text.slice(0, 120);
    } else buf2.push(text);
  }
  flush();
  return {
    segments,
    warnings: ["Word documents have no fixed page numbers. Locators give the section heading and table; add the page number from the original (or its PDF) when citing."],
  };
}

// ── PowerPoint (.pptx) ───────────────────────────────────────────────────────

export function extractPptx(buf: Buffer): Extraction {
  const meta = readZipEntries(buf, ["ppt/presentation.xml", "ppt/_rels/presentation.xml.rels"]);
  const rels = new Map<string, string>();
  for (const r of (meta["ppt/_rels/presentation.xml.rels"] ?? "").matchAll(/<Relationship\b[^>]*>/g)) {
    const id = r[0].match(/Id="([^"]+)"/)?.[1];
    const target = r[0].match(/Target="([^"]+)"/)?.[1];
    if (id && target) rels.set(id, `ppt/${target.replace(/^\/?ppt\//, "").replace(/^\.\.\//, "")}`);
  }
  const order = [...(meta["ppt/presentation.xml"] ?? "").matchAll(/<p:sldId\b[^>]*r:id="([^"]+)"/g)]
    .map((m) => rels.get(m[1]))
    .filter((x): x is string => !!x);
  const files = readZipEntries(buf, order);
  const segments: Segment[] = order.map((path, i) => {
    const xml = files[path] ?? "";
    // Tags may carry attributes (e.g. namespace declarations); <a:p/> is an empty paragraph.
    const paras = (xml.replace(/<a:p\b[^>]*\/>/g, "").match(/<a:p(?:\s[^>]*)?>[\s\S]*?<\/a:p>/g) ?? [])
      .map((p) => decodeXml([...p.matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g)].map((t) => t[1]).join("")).trim())
      .filter(Boolean);
    return { locatorType: "SLIDE" as const, locator: `Slide ${i + 1}`, text: paras.join("\n") };
  });
  const withText = segments.filter((s) => s.text);
  const warnings: string[] = [];
  if (order.length === 0) warnings.push("No slides could be read.");
  else if (withText.length < order.length) warnings.push(`${order.length - withText.length} slide(s) have no text (images or charts); check the original.`);
  return { segments: withText, warnings };
}

// ── Dispatcher ───────────────────────────────────────────────────────────────

export async function extractText(buf: Buffer, mime: string): Promise<Extraction> {
  if (mime === "application/pdf") return extractPdf(buf);
  if (mime === "text/csv") return extractSheets(buf, true);
  if (mime.includes("spreadsheetml") || mime === "application/vnd.ms-excel") return extractSheets(buf, false);
  if (mime.includes("wordprocessingml")) return extractDocx(buf);
  if (mime.includes("presentationml")) return extractPptx(buf);
  return { segments: [], warnings: ["Text can't be extracted from this older file format (.doc/.ppt). Save it as .docx/.pptx or PDF to make its text searchable."] };
}
