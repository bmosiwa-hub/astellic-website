/**
 * Checks AI-suggested evidence against the document text before anything is
 * saved. Pure functions (no I/O), so every rule is unit-tested.
 *
 * A suggestion is dropped unless:
 *  - it points at a part of the document that was actually sent, and
 *  - its quote appears in that part (after normalising spaces, quotes, dashes).
 * Within a kept suggestion, a detail is cleared (left empty, with a note) when
 * the source text doesn't support it:
 *  - an amount whose digits are not in the quote,
 *  - a scale (thousands/millions/billions) not stated in that part,
 *  - a currency not named in that part,
 *  - a finer location (e.g. "row 118") that doesn't exist.
 * Nothing is ever filled in: the checks only remove.
 */
import { applyScale, isScale, normaliseAmount } from "./amounts";
import { EXTRACT_KIND_LABELS, FIGURE_KINDS, SCOPE_LABELS, STAGE_LABELS, STATEMENT_LABELS, THEMES } from "./constants";
import type { Segment } from "./extract";

/** What the model returns for one suggestion (flat, all strings or null). */
export interface AiItem {
  segment: string;
  detail: string | null;
  quote: string;
  kind: string;
  statement_type: string;
  theme: string | null;
  summary: string;
  amount_as_printed: string | null;
  scale: string | null;
  currency: string | null;
  stage: string | null;
  scope: string | null;
  period: string | null;
  funding_source: string | null;
  agent: string | null;
  indicator_value: string | null;
  unit: string | null;
  population: string | null;
  confidence: string;
}

export interface CheckedItem {
  locatorType: Segment["locatorType"];
  locator: string;
  quote: string;
  kind: string;
  statementType: string;
  thematicCategory: string | null;
  summary: string;
  value: Record<string, string | null>;
  confidence: "HIGH" | "MEDIUM" | "LOW";
  /** What the check cleared, shown to the reviewer. */
  notes: string[];
}

export interface CheckResult {
  kept: CheckedItem[];
  dropped: { summary: string; reason: string }[];
}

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

/** Numbers in a text, with thousands separators removed ("1,234,567" → "1234567"). */
export function numbersIn(text: string): string[] {
  const joined = text.replace(/(\d)[,   ](?=\d{3}(?!\d))/g, "$1");
  return [...joined.matchAll(/\d+(?:\.\d+)?/g)].map((m) => canonical(m[0]));
}

function canonical(n: string): string {
  let s = n.replace(/^-/, "").replace(/^0+(?=\d)/, "");
  if (s.includes(".")) s = s.replace(/0+$/, "").replace(/\.$/, "");
  return s;
}

const SCALE_WORDS: Record<string, RegExp> = {
  thousands: /\bthousands?\b|'000|\b000s\b|\(000\)/i,
  millions: /\bmillions?\b|\bmn\b|\bmln\b/i,
  billions: /\bbillions?\b|\bbn\b|\bbln\b/i,
};

/** Ways a currency is commonly written. A currency is kept only if one of these (or its code) is in the text. */
const CURRENCY_MARKS: Record<string, RegExp> = {
  MWK: /\bMK\b|\bkwacha\b/i,
  USD: /US\$|\$|\bdollars?\b/i,
  EUR: /€|\beuros?\b/i,
  GBP: /£|\bpounds? sterling\b/i,
  ZMW: /\bK\d|\bkwacha\b/i,
  KES: /\bKSh\b|\bshillings?\b/i,
  TZS: /\bTSh\b|\bshillings?\b/i,
  UGX: /\bUSh\b|\bshillings?\b/i,
  NGN: /₦|\bnaira\b/i,
  XOF: /\bF\s?CFA\b|\bCFA\b/i,
};

function currencyStated(code: string, text: string): boolean {
  return new RegExp(`\\b${code}\\b`).test(text) || (CURRENCY_MARKS[code]?.test(text) ?? false);
}

const CONFIDENCE = { high: "HIGH", medium: "MEDIUM", low: "LOW" } as const;

export function checkItems(items: AiItem[], segments: Segment[]): CheckResult {
  // A long part may arrive as several pieces with the same locator: search them as one.
  const bySeg = new Map<string, Segment>();
  for (const s of segments) {
    const prev = bySeg.get(s.locator);
    bySeg.set(s.locator, prev ? { ...prev, text: `${prev.text}
${s.text}` } : s);
  }
  const kept: CheckedItem[] = [];
  const dropped: CheckResult["dropped"] = [];
  const seen = new Set<string>();

  for (const it of items) {
    const label = (it.summary || it.quote || "").slice(0, 120);
    const seg = bySeg.get(it.segment?.trim());
    if (!seg) {
      dropped.push({ summary: label, reason: `points to “${it.segment}”, which is not a part of the text that was read` });
      continue;
    }
    const quote = (it.quote ?? "").trim();
    if (quote.length < 8) {
      dropped.push({ summary: label, reason: "no usable quote" });
      continue;
    }
    if (!norm(seg.text).includes(norm(quote))) {
      dropped.push({ summary: label, reason: `its quote was not found in ${seg.locator}` });
      continue;
    }
    if (!(it.kind in EXTRACT_KIND_LABELS)) {
      dropped.push({ summary: label, reason: "unknown kind of information" });
      continue;
    }
    const key = `${seg.locator}|${norm(quote)}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const notes: string[] = [];
    let locator = seg.locator;
    const detail = it.detail?.trim().slice(0, 120);
    if (detail) {
      const row = /\brow\s+(\d+)\b/i.exec(detail);
      if (row && !new RegExp(`^Row ${row[1]}:`, "m").test(seg.text)) notes.push(`AI gave “${detail}”, which isn't in the text; only ${seg.locator} is kept.`);
      else locator = `${seg.locator}, ${detail}`;
    }

    const value: Record<string, string | null> = {};
    if (FIGURE_KINDS.includes(it.kind)) {
      let amount: string | null = null;
      let asReported: string | null = null;
      let scale: string | null = null;
      if (it.amount_as_printed) {
        asReported = normaliseAmount(it.amount_as_printed);
        if (!asReported) notes.push(`AI amount “${it.amount_as_printed}” couldn't be read and was left empty.`);
        else if (!numbersIn(quote).includes(canonical(asReported))) {
          notes.push(`AI amount “${it.amount_as_printed}” is not in the quote and was left empty.`);
          asReported = null;
        } else {
          scale = it.scale && isScale(it.scale) ? it.scale : "units";
          if (scale !== "units" && !SCALE_WORDS[scale].test(seg.text)) {
            notes.push(`AI said “${scale}”, but no scale is stated in ${seg.locator}; amount left empty.`);
            asReported = null;
            scale = null;
          } else amount = applyScale(asReported, scale as "units");
        }
      }
      let currency = it.currency?.trim().toUpperCase() || null;
      if (currency && (!/^[A-Z]{3}$/.test(currency) || !currencyStated(currency, seg.text))) {
        notes.push(`AI said currency “${it.currency}”, which isn't stated in ${seg.locator}; left empty.`);
        currency = null;
      }
      Object.assign(value, {
        amount,
        amountAsReported: asReported,
        scale: asReported ? scale : null,
        currency,
        stage: it.stage && it.stage in STAGE_LABELS ? it.stage : null,
        scope: it.scope && it.scope in SCOPE_LABELS ? it.scope : null,
        period: it.period?.trim().slice(0, 100) || null,
        source: it.funding_source?.trim().slice(0, 200) || null,
        agent: it.agent?.trim().slice(0, 200) || null,
      });
    } else if (it.kind === "INDICATOR_VALUE") {
      let v = it.indicator_value?.trim() || null;
      if (v && !numbersIn(quote).includes(canonical(v.replace(/[%\s]/g, "")))) {
        notes.push(`AI value “${v}” is not in the quote and was left empty.`);
        v = null;
      }
      Object.assign(value, { value: v, unit: it.unit?.trim().slice(0, 40) || null, population: it.population?.trim().slice(0, 200) || null, period: it.period?.trim().slice(0, 100) || null });
    }
    const summary = (it.summary ?? "").trim().slice(0, 4000) || quote.slice(0, 300);
    value.text = summary;

    kept.push({
      locatorType: seg.locatorType,
      locator,
      quote: quote.slice(0, 8000),
      kind: it.kind,
      statementType: it.statement_type in STATEMENT_LABELS ? it.statement_type : "REPORTED_FACT",
      thematicCategory: it.theme && (THEMES as readonly string[]).includes(it.theme) ? it.theme : null,
      summary,
      value,
      confidence: CONFIDENCE[(it.confidence ?? "").toLowerCase() as keyof typeof CONFIDENCE] ?? "LOW",
      notes,
    });
  }
  return { kept, dropped };
}

/** Groups consecutive parts into batches of at most maxChars, keeping parts whole. Long parts are split by line. */
export function planBatches(segments: Segment[], maxChars = 20_000): Segment[][] {
  const pieces: Segment[] = [];
  for (const s of segments) {
    if (!s.text.trim()) continue;
    if (s.text.length <= maxChars) {
      pieces.push(s);
      continue;
    }
    let buf = "";
    for (const line of s.text.split("\n")) {
      if (buf && buf.length + line.length + 1 > maxChars) {
        pieces.push({ ...s, text: buf });
        buf = "";
      }
      buf += (buf ? "\n" : "") + line.slice(0, maxChars);
    }
    if (buf) pieces.push({ ...s, text: buf });
  }
  const batches: Segment[][] = [];
  let cur: Segment[] = [];
  let size = 0;
  for (const p of pieces) {
    if (cur.length && size + p.text.length > maxChars) {
      batches.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(p);
    size += p.text.length;
  }
  if (cur.length) batches.push(cur);
  return batches;
}

export function batchLabel(b: Segment[]): string {
  const first = b[0]?.locator ?? "";
  const last = b[b.length - 1]?.locator ?? "";
  return first === last ? first : `${first} – ${last}`;
}
