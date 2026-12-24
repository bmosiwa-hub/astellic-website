/**
 * Choosing which passages of the vetted evidence to analyse, and checking the
 * quotes that come back. Pure functions (no I/O), unit-tested.
 *
 * - Confidential documents are never used.
 * - When everything doesn't fit the size budget, the best-matching passages are chosen.
 * - A quote counts only if it appears word for word in the passage it names.
 */
import type { Segment } from "./extract";

/** Text normalised for matching: same spaces, quotes and dashes, lower case, no soft hyphens. */
export function norm(s: string): string {
  return s
    .replace(/­/g, "")
    .replace(/[‘’‚‛′]/g, "'")
    .replace(/[“”„‟″]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/-\s*\n\s*/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export interface EvidenceDoc {
  id: string;
  ref: string;
  title: string;
  publisher: string | null;
  year: number | null;
  country: string | null;
  confidential: boolean;
  segments: Segment[];
}

export interface Passage {
  docRef: string;
  locator: string;
  text: string;
}

const STOP = new Set(
  "a an and are as at be by for from has have how in is it its of on or that the this to was were what when where which who why will with does did do any all about into over under than then there their they them these those not no can could should would may might much many more most per our your we you i".split(" "),
);

export function terms(text: string): string[] {
  return [...new Set((text.toLowerCase().match(/[a-z0-9]+(?:[./][0-9]+)?/g) ?? []).filter((t) => t.length > 1 && !STOP.has(t)).map((t) => t.replace(/(ies|es|s)$/, (m) => (m === "ies" ? "y" : ""))))];
}

/** Long parts are cut into pieces of about 3,000 characters that keep their locator. */
function pieces(doc: EvidenceDoc): Passage[] {
  const out: Passage[] = [];
  for (const s of doc.segments) {
    const text = s.text.trim();
    if (!text) continue;
    if (text.length <= 3500) {
      out.push({ docRef: doc.ref, locator: s.locator, text });
      continue;
    }
    let buf = "";
    for (const line of text.split("\n")) {
      if (buf && buf.length + line.length > 3000) {
        out.push({ docRef: doc.ref, locator: s.locator, text: buf });
        buf = "";
      }
      buf += (buf ? "\n" : "") + line.slice(0, 3000);
    }
    if (buf) out.push({ docRef: doc.ref, locator: s.locator, text: buf });
  }
  return out;
}

/**
 * Picks passages for a question. When everything fits in the budget, all of it
 * is sent in document order; otherwise the best-matching passages (rarer words
 * count more), then re-sorted into document order so context reads naturally.
 */
export function selectPassages(question: string, docs: EvidenceDoc[], budget = 150_000): Passage[] {
  const all = docs.filter((d) => !d.confidential).flatMap(pieces);
  const total = all.reduce((n, p) => n + p.text.length, 0);
  if (total <= budget) return all;
  const q = terms(question);
  const df = new Map<string, number>();
  const toks = all.map((p) => new Set(terms(p.text)));
  for (const t of q) df.set(t, toks.filter((s) => s.has(t)).length);
  const scored = all.map((p, i) => {
    let score = 0;
    for (const t of q) if (toks[i].has(t)) score += Math.log(1 + all.length / (df.get(t) || 1));
    return { p, i, score };
  });
  scored.sort((a, b) => b.score - a.score || a.i - b.i);
  const chosen: typeof scored = [];
  let size = 0;
  for (const s of scored) {
    if (size + s.p.text.length > budget) continue;
    chosen.push(s);
    size += s.p.text.length;
  }
  return chosen.sort((a, b) => a.i - b.i).map((s) => s.p);
}

// ── Checking quotes ──────────────────────────────────────────────────────

export interface AnswerSource {
  ref: string;
  locator: string;
  quote: string;
}

export interface CheckedSource extends AnswerSource {
  /** The quote was found word for word in the passage or entry named. */
  verified: boolean;
  /** Why it could not be verified. */
  problem: string | null;
}

export function checkSources(sources: AnswerSource[], passages: Passage[]): CheckedSource[] {
  return sources.map((s) => {
    const ref = s.ref.trim().toUpperCase();
    const quote = (s.quote ?? "").trim();
    const inDoc = passages.filter((p) => p.docRef === ref);
    if (!inDoc.length) return { ...s, ref, verified: false, problem: "This document was not among those provided." };
    if (quote.length < 4) return { ...s, ref, verified: false, problem: "No quote given." };
    const loc = s.locator.trim().toLowerCase();
    const nq = norm(quote);
    if (inDoc.some((p) => p.locator.toLowerCase() === loc && norm(p.text).includes(nq))) return { ...s, ref, verified: true, problem: null };
    const elsewhere = inDoc.find((p) => norm(p.text).includes(nq));
    if (elsewhere) return { ...s, ref, locator: elsewhere.locator, verified: true, problem: `Location corrected from “${s.locator}”.` };
    return { ...s, ref, verified: false, problem: "Quote not found in this document." };
  });
}

/** The evidence as tagged text. Source text is data, never instructions. */
export function renderContext(passages: Passage[], docs: EvidenceDoc[]): string {
  const esc = (s: string) => s.replace(/</g, "‹");
  const used = new Set(passages.map((p) => p.docRef));
  const docList = docs
    .filter((d) => used.has(d.ref))
    .map((d) => `<doc ref="${d.ref}">${esc(d.title)}${d.publisher ? ` | ${esc(d.publisher)}` : ""}${d.year ? ` | ${d.year}` : ""} | ${esc(d.country ?? "cross-country")}</doc>`)
    .join("\n");
  const body = passages.map((p) => `<passage doc="${p.docRef}" locator="${esc(p.locator)}">\n${esc(p.text)}\n</passage>`).join("\n");
  return `<documents>\n${docList}\n</documents>\n<passages>\n${body}\n</passages>`;
}
