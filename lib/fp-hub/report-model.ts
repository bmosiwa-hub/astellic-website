/**
 * Report content model (pure, no I/O).
 *
 * A report is a list of sections. Each section has:
 *  - body: analyst text, editable. Paragraphs are separated by a blank line;
 *    lines starting "- " are bullets. Sources are cited inline by reference,
 *    e.g. [EV-00012], [FIN-00003], [REQ-00001], [REC-00002] or [DOC-00004]
 *    (the workspace forms [E:EV-…] and [F:FIN-…] are accepted too).
 *  - notes and tables: generated from validated data only, never edited by
 *    hand; "Refresh data" rebuilds them.
 *
 * Citations are numbered in order of first appearance across the report and
 * frozen into the report when it is saved, so a final report keeps the
 * status its sources had when it was approved.
 */

export interface ReportTable {
  caption: string;
  head: string[];
  rows: string[][];
  /** Proportional column widths; equal if omitted. */
  widths?: number[];
}

export interface ReportSection {
  key: string;
  heading: string;
  body: string;
  /** Guidance shown to the writer; never exported. */
  hint?: string;
  notes: string[];
  tables: ReportTable[];
}

export type CiteKind = "EV" | "FIN" | "REQ" | "REC" | "DOC";

export interface Citation {
  n: number;
  ref: string;
  kind: CiteKind;
  /** What is cited (summary, record description, recommendation action, document title). */
  label: string;
  /** "DOC-00001 · Title, publisher, year" (empty for a document citation itself). */
  document: string;
  locator: string;
  /** Validation status label at the time of saving. */
  status: string;
  validated: boolean;
  confidential: boolean;
}

export interface Flag {
  section: string;
  level: "block" | "warn";
  text: string;
}

export const CITE_RE = /\[(?:[EF]:)?((?:EV|FIN|REQ|REC|DOC)-\d{5})\]/g;

const HAS_CITE = new RegExp(CITE_RE.source);

export function citeKind(ref: string): CiteKind {
  return ref.slice(0, ref.indexOf("-")) as CiteKind;
}

/** Every text in a section that may carry citations, in reading order. */
function texts(s: ReportSection): string[] {
  return [s.body, ...s.notes, ...s.tables.flatMap((t) => [t.caption, ...t.rows.flat()])];
}

/** Cited references in order of first appearance. */
export function citedRefs(sections: ReportSection[]): string[] {
  const seen: string[] = [];
  for (const s of sections)
    for (const t of texts(s))
      for (const m of t.matchAll(CITE_RE)) if (!seen.includes(m[1])) seen.push(m[1]);
  return seen;
}

/** Replace citation tokens with their numbers: "[EV-00012]" → "[3]". Unknown refs stay visible. */
export function numberCitations(text: string, numbers: Map<string, number>): string {
  return text.replace(CITE_RE, (all, ref: string) => (numbers.has(ref) ? `[${numbers.get(ref)}]` : all)).replace(/\]\s*\[(?=\d)/g, ", ");
}

/** Text split into blocks: paragraphs and bullet lists. */
export type Block = { kind: "p"; text: string } | { kind: "ul"; items: string[] };

export function blocks(body: string): Block[] {
  const out: Block[] = [];
  for (const chunk of body.replace(/\r\n/g, "\n").split(/\n\s*\n/)) {
    const lines = chunk.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    let para: string[] = [];
    let list: string[] = [];
    const flushP = () => {
      if (para.length) out.push({ kind: "p", text: para.join(" ") });
      para = [];
    };
    const flushL = () => {
      if (list.length) out.push({ kind: "ul", items: list });
      list = [];
    };
    for (const l of lines) {
      if (/^[-•*]\s+/.test(l)) {
        flushP();
        list.push(l.replace(/^[-•*]\s+/, ""));
      } else {
        flushL();
        para.push(l);
      }
    }
    flushP();
    flushL();
  }
  return out;
}

/**
 * Figures that should carry a citation: percentages, amounts with
 * thousands separators or scale words, and numbers of 3+ digits that aren't
 * years. Deliberately loose; it only warns.
 */
const FIGURE_RE = /\d+(?:\.\d+)?\s?%|\b\d{1,3}(?:,\d{3})+(?:\.\d+)?\b|\b\d+(?:\.\d+)?\s?(?:million|billion|bn|mn)\b|\b(?!(?:19|20)\d{2}\b)\d{3,}(?:\.\d+)?\b/i;

/** Splits at . ! or ? followed by a space; a citation just after the stop stays with its sentence. */
function sentences(t: string): string[] {
  const parts = t.split(/([.!?])\s+(?!\[(?:[EF]:)?(?:EV|FIN|REQ|REC|DOC)-)/);
  const out: string[] = [];
  for (let i = 0; i < parts.length; i += 2) out.push((parts[i] + (parts[i + 1] ?? "")).trim());
  return out.filter(Boolean);
}

export function uncitedFigures(body: string): string[] {
  const out: string[] = [];
  for (const b of blocks(body))
    for (const t of (b.kind === "p" ? [b.text] : b.items).flatMap(sentences)) if (FIGURE_RE.test(t) && !HAS_CITE.test(t)) out.push(t.length > 80 ? `${t.slice(0, 80)}…` : t);
  return out;
}

/** Problems with a report's content. "block" flags stop it being finalised. */
export function reportFlags(sections: ReportSection[], citations: Map<string, Citation | null>): Flag[] {
  const flags: Flag[] = [];
  for (const s of sections) {
    if (!s.body.trim() && !s.tables.length) flags.push({ section: s.key, level: "block", text: "Section has no text yet." });
    else if (!s.body.trim()) flags.push({ section: s.key, level: "warn", text: "No analysis written; the section shows data only." });
    const refs = new Set<string>();
    for (const t of texts(s)) for (const m of t.matchAll(CITE_RE)) refs.add(m[1]);
    for (const ref of refs) {
      const c = citations.get(ref);
      if (c === undefined || c === null) flags.push({ section: s.key, level: "block", text: `${ref} doesn't exist or isn't accessible.` });
      else if (!c.validated) flags.push({ section: s.key, level: "block", text: `${ref} is not validated (${c.status}). Unvalidated data can't be presented as verified.` });
    }
    const loose = uncitedFigures(s.body);
    if (loose.length) flags.push({ section: s.key, level: "warn", text: `Figures without a citation: “${loose.join("”; “")}”` });
  }
  return flags;
}

export type ReportStatus = "DRAFT" | "IN_REVIEW" | "FINAL";
export type ReportMove = "SUBMIT" | "RETURN" | "FINALISE" | "REOPEN";

export function reportMove(status: ReportStatus, move: ReportMove, ctx: { reason: string | null; blockingFlags: number; involved: boolean }): { ok: true; status: ReportStatus } | { ok: false; error: string } {
  const need = (s: ReportStatus) => (status === s ? null : `Not possible while the report is ${status.toLowerCase().replace("_", " ")}.`);
  const reason = () => (ctx.reason?.trim() ? null : "Give a reason.");
  let err: string | null = null;
  let to: ReportStatus = status;
  switch (move) {
    case "SUBMIT":
      err = need("DRAFT") ?? (ctx.blockingFlags ? `Resolve the ${ctx.blockingFlags} blocking flag(s) first.` : null);
      to = "IN_REVIEW";
      break;
    case "RETURN":
      err = need("IN_REVIEW") ?? reason();
      to = "DRAFT";
      break;
    case "FINALISE":
      err = need("IN_REVIEW") ?? (ctx.involved ? "You created or edited this report, so another reviewer must approve it." : null) ?? (ctx.blockingFlags ? `Resolve the ${ctx.blockingFlags} blocking flag(s) first.` : null);
      to = "FINAL";
      break;
    case "REOPEN":
      err = need("FINAL") ?? reason();
      to = "DRAFT";
      break;
  }
  return err ? { ok: false, error: err } : { ok: true, status: to };
}

export const REPORT_STATUS: Record<ReportStatus, { label: string; tone: "gray" | "amber" | "green" }> = {
  DRAFT: { label: "Draft", tone: "gray" },
  IN_REVIEW: { label: "In review", tone: "amber" },
  FINAL: { label: "Final", tone: "green" },
};

export const REPORT_TYPES: Record<string, string> = {
  COUNTRY_SNAPSHOT: "Country financing snapshot",
  RECOMMENDATION_MATRIX: "Recommendation matrix",
};

/** Keeps edited bodies when data is rebuilt; sections new to the template are added. */
export function mergeRefreshed(old: ReportSection[], fresh: ReportSection[]): ReportSection[] {
  return fresh.map((f) => {
    const o = old.find((s) => s.key === f.key);
    return o ? { ...f, body: o.body } : f;
  });
}

/** Safe file name for downloads. */
export function fileStem(title: string, version: number): string {
  return `${title.replace(/[^A-Za-z0-9 _-]+/g, "").trim().replace(/\s+/g, "-").slice(0, 80) || "report"}-v${version}`;
}
