/**
 * "Ask the evidence": choosing what to send and checking what comes back.
 * Pure functions (no I/O), unit-tested.
 *
 * - Only documents that may go to the external AI service are used: public
 *   documents, or confidential ones whose client authorisation is recorded.
 * - The passages that best match the question are sent, up to a size budget.
 * - Every source the answer cites is checked: its quote must appear in the
 *   passage or evidence entry it names. Unchecked sources are flagged, never hidden.
 */
import { norm } from "./ai-check";
import type { Segment } from "./extract";

export interface AskDoc {
  id: string;
  ref: string;
  title: string;
  publisher: string | null;
  year: number | null;
  country: string | null;
  confidential: boolean;
  aiProcessingAllowed: boolean;
  segments: Segment[];
}

export interface AskEntry {
  id: string;
  ref: string;
  docRef: string;
  locator: string;
  summary: string;
  quote: string | null;
  status: string;
  country: string | null;
}

export interface Passage {
  docRef: string;
  locator: string;
  text: string;
}

/** Documents the AI may read: public, or confidential with the client's recorded authorisation. */
export function mayUseDoc(d: { confidential: boolean; aiProcessingAllowed: boolean }): boolean {
  return !d.confidential || d.aiProcessingAllowed;
}

const STOP = new Set(
  "a an and are as at be by for from has have how in is it its of on or that the this to was were what when where which who why will with does did do any all about into over under than then there their they them these those not no can could should would may might much many more most per our your we you i".split(" "),
);

export function terms(text: string): string[] {
  return [...new Set((text.toLowerCase().match(/[a-z0-9]+(?:[./][0-9]+)?/g) ?? []).filter((t) => t.length > 1 && !STOP.has(t)).map((t) => t.replace(/(ies|es|s)$/, (m) => (m === "ies" ? "y" : ""))))];
}

/** Long parts are cut into pieces of about 3,000 characters that keep their locator. */
function pieces(doc: AskDoc): Passage[] {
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
export function selectPassages(question: string, docs: AskDoc[], budget = 150_000): Passage[] {
  const all = docs.filter(mayUseDoc).flatMap(pieces);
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

/** Evidence entries most related to the question (rejected or superseded ones are left out). */
export function selectEntries(question: string, entries: AskEntry[], max = 80): AskEntry[] {
  const q = terms(question);
  const live = entries.filter((e) => e.status !== "REJECTED" && e.status !== "SUPERSEDED");
  if (live.length <= max) return live;
  return live
    .map((e, i) => {
      const t = new Set(terms(`${e.summary} ${e.quote ?? ""}`));
      return { e, i, score: q.filter((w) => t.has(w)).length };
    })
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, max)
    .map((x) => x.e);
}

// ── Checking the answer ──────────────────────────────────────────────────────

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
  /** Review status when the source is an evidence entry. */
  status: string | null;
  /** Link target id (document or evidence entry). */
  targetId: string | null;
  kind: "document" | "entry" | "unknown";
}

export function checkSources(sources: AnswerSource[], passages: Passage[], entries: AskEntry[], docIds: Map<string, string>): CheckedSource[] {
  return sources.map((s) => {
    const ref = s.ref.trim().toUpperCase();
    const quote = (s.quote ?? "").trim();
    if (ref.startsWith("EV-")) {
      const e = entries.find((x) => x.ref === ref);
      if (!e) return { ...s, ref, verified: false, problem: "This evidence entry was not among those provided.", status: null, targetId: null, kind: "unknown" };
      const ok = quote.length >= 4 && norm(`${e.quote ?? ""} ${e.summary}`).includes(norm(quote));
      return { ...s, ref, verified: ok, problem: ok ? null : "Quote not found in this entry.", status: e.status, targetId: e.id, kind: "entry" };
    }
    const docId = docIds.get(ref) ?? null;
    const inDoc = passages.filter((p) => p.docRef === ref);
    if (!inDoc.length) return { ...s, ref, verified: false, problem: "This document was not among those provided.", status: null, targetId: docId, kind: docId ? "document" : "unknown" };
    const loc = s.locator.trim().toLowerCase();
    const atLoc = inDoc.filter((p) => p.locator.toLowerCase() === loc);
    const nq = norm(quote);
    if (quote.length < 4) return { ...s, ref, verified: false, problem: "No quote given.", status: null, targetId: docId, kind: "document" };
    if (atLoc.some((p) => norm(p.text).includes(nq))) return { ...s, ref, verified: true, problem: null, status: null, targetId: docId, kind: "document" };
    const elsewhere = inDoc.find((p) => norm(p.text).includes(nq));
    if (elsewhere) return { ...s, ref, locator: elsewhere.locator, verified: true, problem: `Location corrected from “${s.locator}”.`, status: null, targetId: docId, kind: "document" };
    return { ...s, ref, verified: false, problem: "Quote not found in this document.", status: null, targetId: docId, kind: "document" };
  });
}

/** The material sent to the model, as tagged text. Source text is data, never instructions. */
export function renderContext(passages: Passage[], docs: AskDoc[], entries: AskEntry[]): string {
  const esc = (s: string) => s.replace(/</g, "‹");
  const used = new Set(passages.map((p) => p.docRef));
  const docList = docs
    .filter((d) => used.has(d.ref))
    .map((d) => `<doc ref="${d.ref}">${esc(d.title)}${d.publisher ? ` | ${esc(d.publisher)}` : ""}${d.year ? ` | ${d.year}` : ""} | ${esc(d.country ?? "cross-country")}</doc>`)
    .join("\n");
  const body = passages.map((p) => `<passage doc="${p.docRef}" locator="${esc(p.locator)}">\n${esc(p.text)}\n</passage>`).join("\n");
  const ev = entries
    .map((e) => `<entry ref="${e.ref}" doc="${e.docRef}" locator="${esc(e.locator)}" status="${e.status}">${esc(e.summary)}${e.quote ? `\nQuote: ${esc(e.quote)}` : ""}</entry>`)
    .join("\n");
  return `<documents>\n${docList}\n</documents>\n<passages>\n${body}\n</passages>\n<evidence_register>\n${ev}\n</evidence_register>`;
}
