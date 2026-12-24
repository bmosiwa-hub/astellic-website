/**
 * Checks AI-generated insights against the vetted evidence before they are
 * saved. Pure functions (no I/O), unit-tested. The checks only remove or flag:
 *
 *  - A source is kept only when its quote appears word for word in the document it names.
 *  - A finding with no confirmed source is dropped.
 *  - Every number in the text must appear in one of the finding's confirmed
 *    quotes; otherwise the insight carries a warning for the administrator.
 *  - A chart is kept only when every bar's value appears in its own confirmed
 *    quote, and there are at least two bars.
 */
import { checkSources, type AnswerSource, type Passage } from "./ask";
import { INSIGHT_THEMES } from "./constants";

export interface RawInsight {
  kind: "FINDING" | "GAP";
  theme: string;
  headline: string;
  body: string;
  implication: string;
  replaces: string | null;
  sources: AnswerSource[];
  chart: { title: string; unit: string; points: { label: string; value: string; source: AnswerSource }[] } | null;
}

export interface InsightSource {
  ref: string;
  locator: string;
  quote: string;
}

export interface InsightChart {
  title: string;
  unit: string;
  points: { label: string; valueText: string; value: number; ref: string; locator: string; quote: string }[];
}

export interface CleanInsight {
  kind: "FINDING" | "GAP";
  theme: string;
  headline: string;
  body: string;
  implication: string | null;
  replacesRef: string | null;
  sources: InsightSource[];
  chart: InsightChart | null;
  warnings: string[];
}

/** Numbers in a text in comparable form ("1,200.50" → "1200.5"). */
export function numbersIn(text: string): string[] {
  return (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => String(Number(n.replace(/,/g, "")))).filter((n) => n !== "NaN");
}

/** Numbers stated in the text that no quote contains. Calendar years and counts up to ten are ignored. */
export function unsupportedNumbers(text: string, quotes: string[]): string[] {
  const have = new Set(quotes.flatMap(numbersIn));
  const out = numbersIn(text.replace(/\bFY\s?\d{2,4}(?:\s?[/–-]\s?\d{2,4})?\b|\b(?:19|20)\d{2}\s?[/–-]\s?\d{2,4}\b/gi, " ").replace(/FP\s?2030/gi, " ")).filter((n) => {
    const v = Number(n);
    if (Number.isInteger(v) && ((v >= 1950 && v <= 2100) || v <= 10)) return false;
    return !have.has(n);
  });
  return [...new Set(out)];
}

export function checkInsights(raw: RawInsight[], passages: Passage[], publishedRefs: string[]): { insights: CleanInsight[]; dropped: number } {
  const verify = (sources: AnswerSource[]): { ok: InsightSource[]; bad: number } => {
    const checked = checkSources(sources, passages, [], new Map());
    const ok = checked.filter((s) => s.verified).map((s) => ({ ref: s.ref, locator: s.locator, quote: s.quote.trim() }));
    return { ok, bad: checked.length - ok.length };
  };
  const insights: CleanInsight[] = [];
  let dropped = 0;
  for (const r of raw) {
    const headline = r.headline.trim().slice(0, 300);
    const body = r.body.trim().slice(0, 4000);
    if (!headline || !body || !(r.theme in INSIGHT_THEMES)) {
      dropped++;
      continue;
    }
    const { ok, bad } = verify(r.sources);
    if (r.kind === "FINDING" && !ok.length) {
      dropped++;
      continue;
    }
    const warnings: string[] = [];
    if (bad) warnings.push(`${bad} cited quote${bad === 1 ? " was" : "s were"} not found in the evidence and removed.`);

    let chart: InsightChart | null = null;
    if (r.chart && r.chart.points.length >= 2) {
      const points = r.chart.points.map((p) => {
        const s = verify([p.source]).ok[0];
        const value = Number(p.value.replace(/,/g, ""));
        return s && Number.isFinite(value) && value >= 0 && numbersIn(s.quote).includes(String(value))
          ? { label: p.label.trim().slice(0, 80), valueText: p.value.trim(), value, ...s }
          : null;
      });
      if (points.every((p) => p !== null)) chart = { title: r.chart.title.trim().slice(0, 200), unit: r.chart.unit.trim().slice(0, 60), points: points as InsightChart["points"] };
      else warnings.push("A chart was removed because a value couldn't be confirmed in its source.");
    }

    const quotes = [...ok.map((s) => s.quote), ...(chart?.points.map((p) => p.quote) ?? [])];
    const missing = unsupportedNumbers(`${headline} ${body} ${r.implication}`, quotes);
    if (missing.length) warnings.push(`Number${missing.length === 1 ? "" : "s"} not in the cited quotes: ${missing.join(", ")}. Check before publishing.`);

    insights.push({
      kind: r.kind,
      theme: r.theme,
      headline,
      body,
      implication: r.implication.trim().slice(0, 1500) || null,
      replacesRef: r.replaces && publishedRefs.includes(r.replaces) ? r.replaces : null,
      sources: ok,
      chart,
      warnings,
    });
  }
  return { insights, dropped };
}

/** Every document an insight relies on (text sources and chart values). */
export function insightDocRefs(i: { sources: unknown; chart: unknown }): string[] {
  const s = (i.sources as InsightSource[] | null) ?? [];
  const c = (i.chart as InsightChart | null)?.points ?? [];
  return [...new Set([...s, ...c].map((x) => x.ref))];
}
