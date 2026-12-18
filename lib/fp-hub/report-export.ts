/**
 * Word (DOCX) and PDF rendering of a report (server only).
 *
 * Both formats carry the same content: a cover, numbered sections, data
 * notes and tables, then the references and evidence annex. Citations in the
 * text become [n] pointing to the annex. Anything not final is marked DRAFT
 * on every page and shows its open flags.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { blocks, numberCitations, type Citation, type Flag, type ReportSection, type ReportTable } from "./report-model";

export interface ExportInput {
  title: string;
  typeLabel: string;
  countries: string;
  version: number;
  status: "DRAFT" | "IN_REVIEW" | "FINAL";
  date: Date;
  sections: ReportSection[];
  citations: Citation[];
  flags: Flag[];
}

const NAVY = "1B2A4A";
const TEAL = "0D7A6E";
const MUTED = "6B7A99";
const LIGHT = "F4F6F9";
const RED = "B91C1C";
const ORG = "Astellic Group Ltd.";

const statusLine = (x: ExportInput) => (x.status === "FINAL" ? `Version ${x.version} · Final` : `Version ${x.version} · ${x.status === "IN_REVIEW" ? "In review" : "Draft"}: not for circulation`);
const dateText = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const METHOD =
  "Figures in this report are drawn only from data validated in the Astellic FP Financing Hub. Where data are unavailable this is stated; nothing has been estimated or filled in. Numbers in square brackets refer to the references and evidence annex.";

async function logo(): Promise<Uint8Array | null> {
  try {
    return new Uint8Array(await readFile(path.join(process.cwd(), "public", "logo.png")));
  } catch {
    return null;
  }
}

function prepare(x: ExportInput) {
  const numbers = new Map(x.citations.map((c) => [c.ref, c.n]));
  const cite = (t: string) => numberCitations(t, numbers);
  const draft = x.status !== "FINAL";
  return { cite, draft };
}

// ── Word ─────────────────────────────────────────────────────────────────────

export async function toDocx(x: ExportInput): Promise<Buffer> {
  const { cite, draft } = prepare(x);
  const img = await logo();
  const CONTENT = 9638; // A4 width minus 2 cm margins, in twentieths of a point
  const p = (text: string, o: { size?: number; bold?: boolean; italics?: boolean; color?: string; after?: number; bullet?: boolean; align?: (typeof AlignmentType)[keyof typeof AlignmentType] } = {}) =>
    new Paragraph({
      ...(o.bullet ? { bullet: { level: 0 } } : {}),
      alignment: o.align,
      spacing: { after: o.after ?? 120, line: 276 },
      children: [new TextRun({ text, size: o.size ?? 21, bold: o.bold, italics: o.italics, color: o.color })],
    });
  const box = (text: string, fill: string, color: string) =>
    new Paragraph({
      shading: { type: ShadingType.CLEAR, color: "auto", fill },
      border: { left: { style: BorderStyle.SINGLE, size: 18, color, space: 6 } },
      spacing: { before: 60, after: 120 },
      children: [new TextRun({ text, size: 18, color })],
    });
  const table = (t: ReportTable) => {
    const w = t.widths ?? t.head.map(() => 1);
    const sum = w.reduce((a, b) => a + b, 0);
    const cols = w.map((v) => Math.floor((v / sum) * CONTENT));
    const cell = (text: string, i: number, head: boolean) =>
      new TableCell({
        width: { size: cols[i], type: WidthType.DXA },
        margins: { top: 50, bottom: 50, left: 70, right: 70 },
        ...(head ? { shading: { type: ShadingType.CLEAR, color: "auto", fill: LIGHT } } : {}),
        children: [new Paragraph({ children: [new TextRun({ text, size: 16, bold: head, color: head ? NAVY : undefined })] })],
      });
    return [
      p(t.caption, { size: 18, bold: true, color: NAVY, after: 60 }),
      new Table({
        width: { size: CONTENT, type: WidthType.DXA },
        columnWidths: cols,
        rows: [new TableRow({ tableHeader: true, cantSplit: true, children: t.head.map((h, i) => cell(h, i, true)) }), ...t.rows.map((r) => new TableRow({ cantSplit: true, children: r.map((c, i) => cell(cite(c), i, false)) }))],
      }),
      p("", { after: 120 }),
    ];
  };

  const cover: Paragraph[] = [
    // The logo is white and gold lettering made for a dark background, so it sits on a navy band.
    ...(img ? [new Paragraph({ shading: { type: ShadingType.CLEAR, color: "auto", fill: NAVY }, spacing: { after: 600 }, children: [new ImageRun({ type: "png", data: img, transformation: { width: 170, height: 86 } })] })] : []),
    p(x.typeLabel.toUpperCase(), { size: 20, bold: true, color: TEAL, after: 120 }),
    p(x.title, { size: 44, bold: true, color: NAVY, after: 240 }),
    p(x.countries, { size: 24, color: NAVY, after: 120 }),
    p(`${statusLine(x)} · ${dateText(x.date)}`, { size: 20, color: draft ? RED : MUTED, after: 480 }),
    ...(draft ? [box(`DRAFT. This report has not been approved. ${x.flags.length ? `${x.flags.length} flag(s) are open and shown in the text.` : ""}`.trim(), "FEF2F2", RED)] : []),
    p(METHOD, { size: 18, color: MUTED, after: 120 }),
    p(`Prepared by ${ORG}`, { size: 18, color: MUTED }),
  ];

  const body: Array<Paragraph | Table> = [];
  x.sections.forEach((s, i) => {
    body.push(new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: i === 0, spacing: { before: 240, after: 120 }, children: [new TextRun({ text: `${i + 1}. ${s.heading}`, color: NAVY, bold: true, size: 30 })] }));
    if (draft) for (const f of x.flags.filter((f) => f.section === s.key)) body.push(box(`${f.level === "block" ? "Must fix" : "Check"}: ${f.text}`, f.level === "block" ? "FEF2F2" : "FFFBEB", f.level === "block" ? RED : "92400E"));
    for (const b of blocks(s.body)) {
      if (b.kind === "p") body.push(p(cite(b.text)));
      else for (const it of b.items) body.push(p(cite(it), { bullet: true, after: 60 }));
    }
    for (const n of s.notes) body.push(p(`Data note: ${cite(n)}`, { size: 17, italics: true, color: MUTED, after: 80 }));
    for (const t of s.tables) body.push(...table(t));
  });

  body.push(new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, spacing: { after: 120 }, children: [new TextRun({ text: `${x.sections.length + 1}. References and evidence annex`, color: NAVY, bold: true, size: 30 })] }));
  if (!x.citations.length) body.push(p("No sources cited."));
  else
    body.push(
      ...table({
        caption: "Sources cited in this report",
        head: ["No.", "Reference", "Source and location", "Status"],
        rows: x.citations.map((c) => [`[${c.n}]`, `${c.ref}: ${c.label}`, `${c.document || "—"}${c.locator ? `, ${c.locator}` : ""}${c.confidential ? " (confidential source)" : ""}`, c.status]),
        widths: [0.5, 3.2, 3.2, 1.1],
      }),
    );

  const header = new Header({
    children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `${x.title} · ${statusLine(x)}`, size: 16, color: draft ? RED : MUTED })] })],
  });
  const footer = new Footer({
    children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [`${ORG} · Page `, PageNumber.CURRENT, " of ", PageNumber.TOTAL_PAGES], size: 16, color: MUTED })] })],
  });
  const doc = new Document({
    creator: ORG,
    title: x.title,
    description: `${x.typeLabel}, ${statusLine(x)}`,
    styles: { default: { document: { run: { font: "Arial", size: 21 } } } },
    sections: [
      {
        properties: { titlePage: true, page: { margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } },
        headers: { default: header, first: new Header({ children: [] }) },
        footers: { default: footer, first: new Footer({ children: [] }) },
        children: [...cover, ...body],
      },
    ],
  });
  return Packer.toBuffer(doc);
}

// ── PDF ──────────────────────────────────────────────────────────────────────

const hex = (h: string) => rgb(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255);

/** Standard PDF fonts cover Western European text only; map the rest to close equivalents. */
const SUBST: Record<string, string> = { "→": "->", "←": "<-", "≥": ">=", "≤": "<=", "−": "-", "‑": "-", "×": "x", "≈": "~", " ": " ", " ": " ", "\t": " " };
function safeText(font: PDFFont, text: string, cache: Map<string, string>): string {
  let out = "";
  for (const ch of text) {
    let v = cache.get(ch);
    if (v === undefined) {
      v = SUBST[ch] ?? ch;
      try {
        font.widthOfTextAtSize(v, 10);
      } catch {
        v = "?";
      }
      cache.set(ch, v);
    }
    out += v;
  }
  return out;
}

export async function toPdf(x: ExportInput): Promise<Uint8Array> {
  const { cite, draft } = prepare(x);
  const pdf = await PDFDocument.create();
  pdf.setTitle(x.title);
  pdf.setAuthor(ORG);
  pdf.setSubject(`${x.typeLabel}, ${statusLine(x)}`);
  const F = { r: await pdf.embedFont(StandardFonts.Helvetica), b: await pdf.embedFont(StandardFonts.HelveticaBold), i: await pdf.embedFont(StandardFonts.HelveticaOblique) };
  const cache = new Map<string, string>();
  const W = 595.28, H = 841.89, M = 56, CW = W - 2 * M, TOP = H - M - 10, BOTTOM = M + 14;
  let page: PDFPage = pdf.addPage([W, H]);
  let y = TOP;
  const newPage = () => {
    page = pdf.addPage([W, H]);
    y = TOP;
  };
  const ensure = (h: number) => {
    if (y - h < BOTTOM) newPage();
  };
  const wrap = (text: string, font: PDFFont, size: number, width: number): string[] => {
    const lines: string[] = [];
    for (const para of safeText(font, text, cache).split("\n")) {
      let line = "";
      for (const word of para.split(/\s+/).filter(Boolean)) {
        const tryLine = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(tryLine, size) <= width) line = tryLine;
        else {
          if (line) lines.push(line);
          // Break words longer than the column.
          let w = word;
          while (font.widthOfTextAtSize(w, size) > width && w.length > 1) {
            let k = w.length - 1;
            while (k > 1 && font.widthOfTextAtSize(w.slice(0, k), size) > width) k--;
            lines.push(w.slice(0, k));
            w = w.slice(k);
          }
          line = w;
        }
      }
      lines.push(line);
    }
    return lines;
  };
  const text = (t: string, o: { font?: PDFFont; size?: number; color?: string; indent?: number; after?: number; bullet?: boolean } = {}) => {
    const font = o.font ?? F.r, size = o.size ?? 10, lh = size * 1.4, ind = o.indent ?? 0;
    const lines = wrap(t, font, size, CW - ind - (o.bullet ? 12 : 0));
    lines.forEach((l, i) => {
      ensure(lh);
      if (o.bullet && i === 0) page.drawText("•", { x: M + ind, y: y - size, size, font, color: hex(o.color ?? "222222") });
      page.drawText(l, { x: M + ind + (o.bullet ? 12 : 0), y: y - size, size, font, color: hex(o.color ?? "222222") });
      y -= lh;
    });
    y -= o.after ?? 6;
  };
  const box = (t: string, fill: string, color: string) => {
    const size = 8.5, lh = size * 1.4;
    const lines = wrap(t, F.r, size, CW - 16);
    const h = lines.length * lh + 8;
    ensure(h + 4);
    page.drawRectangle({ x: M, y: y - h, width: CW, height: h, color: hex(fill) });
    page.drawRectangle({ x: M, y: y - h, width: 2.5, height: h, color: hex(color) });
    lines.forEach((l, i) => page.drawText(l, { x: M + 10, y: y - 4 - size - i * lh, size, font: F.r, color: hex(color) }));
    y -= h + 8;
  };
  const table = (t: ReportTable) => {
    const size = 7.5, lh = size * 1.3, pad = 3;
    const w = t.widths ?? t.head.map(() => 1);
    const sum = w.reduce((a, b) => a + b, 0);
    const cols = w.map((v) => (v / sum) * CW);
    const maxRowH = TOP - BOTTOM - 40;
    const layout = (cells: string[], font: PDFFont) => {
      const ls = cells.map((c, i) => wrap(c, font, size, cols[i] - 2 * pad));
      let h = Math.max(...ls.map((l) => l.length)) * lh + 2 * pad;
      if (h > maxRowH) {
        const keep = Math.floor((maxRowH - 2 * pad) / lh);
        ls.forEach((l, i) => l.length > keep && (ls[i] = [...l.slice(0, keep - 1), "… (continued in the Word version)"]));
        h = maxRowH;
      }
      return { ls, h };
    };
    const draw = (row: { ls: string[][]; h: number }, head: boolean) => {
      if (head) page.drawRectangle({ x: M, y: y - row.h, width: CW, height: row.h, color: hex(LIGHT) });
      let x0 = M;
      row.ls.forEach((lines, i) => {
        lines.forEach((l, k) => page.drawText(l, { x: x0 + pad, y: y - pad - size - k * lh, size, font: head ? F.b : F.r, color: hex(head ? NAVY : "222222") }));
        x0 += cols[i];
      });
      page.drawLine({ start: { x: M, y: y - row.h }, end: { x: M + CW, y: y - row.h }, thickness: 0.4, color: hex("D1D5DB") });
      y -= row.h;
    };
    text(t.caption, { font: F.b, size: 8.5, color: NAVY, after: 3 });
    const head = layout(t.head, F.b);
    ensure(head.h + lh * 2);
    page.drawLine({ start: { x: M, y }, end: { x: M + CW, y }, thickness: 0.4, color: hex("D1D5DB") });
    draw(head, true);
    for (const r of t.rows) {
      const row = layout(r.map(cite), F.r);
      if (y - row.h < BOTTOM) {
        newPage();
        draw(head, true);
      }
      draw(row, false);
    }
    y -= 10;
  };
  const heading = (t: string) => {
    ensure(40);
    y -= 6;
    text(t, { font: F.b, size: 15, color: NAVY, after: 8 });
  };

  // Cover
  const png = await logo();
  if (png) {
    const im = await pdf.embedPng(png);
    const w = 150, h = (im.height / im.width) * w;
    // White and gold lettering: draw it on a navy band across the top of the cover.
    const band = h + 36;
    page.drawRectangle({ x: 0, y: H - band, width: W, height: band, color: hex(NAVY) });
    page.drawImage(im, { x: M - 10, y: H - band + 18, width: w, height: h });
    y = H - band - 70;
  } else y = TOP - 60;
  text(x.typeLabel.toUpperCase(), { font: F.b, size: 10, color: TEAL, after: 8 });
  text(x.title, { font: F.b, size: 24, color: NAVY, after: 14 });
  text(x.countries, { size: 12, color: NAVY, after: 6 });
  text(`${statusLine(x)} · ${dateText(x.date)}`, { size: 10, color: draft ? RED : MUTED, after: 24 });
  if (draft) box(`DRAFT. This report has not been approved. ${x.flags.length ? `${x.flags.length} flag(s) are open and shown in the text.` : ""}`.trim(), "FEF2F2", RED);
  text(METHOD, { size: 9, color: MUTED, after: 6 });
  text(`Prepared by ${ORG}`, { size: 9, color: MUTED });

  // Sections
  x.sections.forEach((s, i) => {
    if (i === 0) newPage();
    heading(`${i + 1}. ${s.heading}`);
    if (draft) for (const f of x.flags.filter((f) => f.section === s.key)) box(`${f.level === "block" ? "Must fix" : "Check"}: ${f.text}`, f.level === "block" ? "FEF2F2" : "FFFBEB", f.level === "block" ? RED : "92400E");
    for (const b of blocks(s.body)) {
      if (b.kind === "p") text(cite(b.text), { after: 7 });
      else for (const it of b.items) text(cite(it), { bullet: true, after: 3 });
    }
    for (const n of s.notes) text(`Data note: ${cite(n)}`, { font: F.i, size: 8.5, color: MUTED, after: 4 });
    if (s.notes.length) y -= 4;
    for (const t of s.tables) table(t);
  });

  newPage();
  heading(`${x.sections.length + 1}. References and evidence annex`);
  if (!x.citations.length) text("No sources cited.");
  else
    table({
      caption: "Sources cited in this report",
      head: ["No.", "Reference", "Source and location", "Status"],
      rows: x.citations.map((c) => [`[${c.n}]`, `${c.ref}: ${c.label}`, `${c.document || "—"}${c.locator ? `, ${c.locator}` : ""}${c.confidential ? " (confidential source)" : ""}`, c.status]),
      widths: [0.5, 3.2, 3.2, 1.1],
    });

  // Running header and footer (not on the cover).
  const pages = pdf.getPages();
  pages.forEach((pg, i) => {
    if (i === 0) return;
    const head = safeText(F.r, `${x.title} · ${statusLine(x)}`, cache);
    const hs = 7.5;
    const hw = F.r.widthOfTextAtSize(head, hs);
    pg.drawText(hw > CW ? `${head.slice(0, Math.floor((head.length * CW) / hw) - 2)}…` : head, { x: Math.max(M, W - M - hw), y: H - M + 14, size: hs, font: F.r, color: hex(draft ? RED : MUTED) });
    const foot = `${ORG} · Page ${i + 1} of ${pages.length}`;
    pg.drawText(foot, { x: (W - F.r.widthOfTextAtSize(foot, 7.5)) / 2, y: M - 24, size: 7.5, font: F.r, color: hex(MUTED) });
    if (draft) pg.drawText("DRAFT", { x: M, y: H - M + 14, size: 7.5, font: F.b, color: hex(RED) });
  });
  return pdf.save();
}
