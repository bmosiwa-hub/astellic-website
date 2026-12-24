/**
 * Snapshots: the hub's "Insights". Each one synthesises the vetted evidence for
 * a country, several countries, a region, a continent or the world into a page
 * a policymaker can use. Pure functions (no I/O), unit-tested.
 *
 * The checks only remove or flag, as for summaries (insights.ts):
 *  - A quote must appear word for word in the document it names.
 *  - A figure, table cell or chart value must appear in its own quote.
 *  - A section or point for decision with no confirmed source is removed.
 *  - Any other number that no quote contains is flagged for the administrator.
 */
import { checkSources, type AnswerSource, type Passage } from "./ask";
import { numbersIn, unsupportedNumbers, type InsightChart, type InsightSource, type RawInsight } from "./insights";

/** From the widest view to the narrowest, the order used on the public hub. */
export const SNAPSHOT_LEVELS: Record<string, string> = {
  GLOBAL: "Global",
  CONTINENT: "Continental",
  REGION: "Regional",
  MULTI_COUNTRY: "Several countries",
  COUNTRY: "Country",
};

export const SNAPSHOT_TOPICS: Record<string, string> = {
  NEED: "Need and funding gap",
  DOMESTIC: "Government funding",
  DONORS: "Donor funding",
  SUPPLY: "Contraceptive supply",
  ACCESS: "Household costs and access",
  POLICY: "Commitments and plans",
  OUTLOOK: "Risks and outlook",
};

export interface SnapshotPlace {
  level: string;
  area: string;
  /** Hub countries it draws on, in hub order. */
  countries: string[];
}

/** Works out the place a snapshot is about, or says what's wrong. `available` lists the hub's countries. */
export function snapshotPlace(level: string, area: string | null | undefined, chosen: string[], available: string[]): SnapshotPlace | { error: string } {
  if (!(level in SNAPSHOT_LEVELS)) return { error: "Choose the level of the insight." };
  const key = (s: string) => s.trim().toLowerCase();
  const unknown = chosen.filter((c) => !available.some((a) => key(a) === key(c)));
  if (unknown.length) return { error: `Not a country in the hub: ${unknown.join(", ")}. Available: ${available.join(", ")}.` };
  const countries = level === "GLOBAL" ? available : available.filter((a) => chosen.some((c) => key(c) === key(a)));
  const name = (area ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
  switch (level) {
    case "GLOBAL":
      return { level, area: "Global", countries };
    case "COUNTRY":
      return countries.length === 1 ? { level, area: countries[0], countries } : { error: "Choose one country." };
    case "MULTI_COUNTRY":
      if (countries.length < 2) return { error: "Choose at least two countries." };
      return { level, area: `${countries.slice(0, -1).join(", ")} and ${countries.at(-1)}`, countries };
    default:
      return name ? { level, area: name, countries } : { error: `Give the name of the ${level === "REGION" ? "region" : "continent"}.` };
  }
}

type Source = InsightSource;
export interface Figure extends Source {
  label: string;
  value: string;
  period: string;
}
export interface Cell extends Source {
  value: string;
  period: string;
}
export interface SnapshotContent {
  bottomLine: string;
  figures: Figure[];
  sections: { topic: string; headline: string; text: string; sources: Source[]; chart: InsightChart | null }[];
  comparison: { title: string; note: string; columns: string[]; rows: { country: string; cells: (Cell | null)[] }[] } | null;
  considerations: { text: string; sources: Source[] }[];
  gaps: string[];
}

export interface RawSnapshot {
  title: string;
  bottomLine: string;
  figures: { label: string; value: string; period: string; source: AnswerSource }[];
  sections: { topic: string; headline: string; text: string; sources: AnswerSource[]; chart: RawInsight["chart"] }[];
  comparison: { title: string; note: string; columns: string[]; rows: { country: string; cells: ({ value: string; period: string; source: AnswerSource } | null)[] }[] } | null;
  considerations: { text: string; sources: AnswerSource[] }[];
  gaps: string[];
}

const cut = (s: string, n: number) => s.trim().slice(0, n);
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Every source a snapshot relies on, in reading order. */
export function snapshotSources(c: SnapshotContent): Source[] {
  return [
    ...c.figures,
    ...c.sections.flatMap((s) => [...s.sources, ...(s.chart?.points ?? [])]),
    ...(c.comparison?.rows.flatMap((r) => r.cells.filter((x) => x !== null)) ?? []),
    ...c.considerations.flatMap((x) => x.sources),
  ].map(({ ref, locator, quote }) => ({ ref, locator, quote }));
}

export function snapshotDocRefs(c: SnapshotContent): string[] {
  return [...new Set(snapshotSources(c).map((s) => s.ref))];
}

/** One warning per part whose numbers its quotes don't contain. Recomputed after edits. */
export function numberWarnings(title: string, c: SnapshotContent): string[] {
  const all = snapshotSources(c).map((s) => s.quote);
  const out: string[] = [];
  const check = (where: string, text: string, quotes: string[]) => {
    const missing = unsupportedNumbers(text, quotes);
    if (missing.length) out.push(`Number${missing.length === 1 ? "" : "s"} not in the cited quotes (${where}): ${missing.join(", ")}. Check before publishing.`);
  };
  check("title and main message", `${title} ${c.bottomLine}`, all);
  for (const f of c.figures) check(`figure “${cut(f.label, 60)}”`, `${f.label} ${f.value} ${f.period}`, [f.quote]);
  for (const s of c.sections) check(SNAPSHOT_TOPICS[s.topic] ?? s.topic, `${s.headline} ${s.text}`, [...s.sources, ...(s.chart?.points ?? [])].map((x) => x.quote));
  if (c.comparison) check("comparison table", `${c.comparison.title} ${c.comparison.note} ${c.comparison.columns.join(" ")}`, all);
  c.considerations.forEach((x, i) => check(`point for decision ${i + 1}`, x.text, x.sources.map((s) => s.quote)));
  check("what isn't known", c.gaps.join(" "), all);
  return out;
}

export interface CheckedSnapshot {
  title: string;
  content: SnapshotContent;
  warnings: string[];
}

/** Null when too little is supported by the evidence to be worth keeping. */
export function checkSnapshot(raw: RawSnapshot, passages: Passage[], countries: string[], docCountry: Map<string, string | null>): CheckedSnapshot | null {
  const removed = { quotes: 0, figures: 0, sections: 0, charts: 0, cells: 0, considerations: 0 };
  const verify = (sources: AnswerSource[]): Source[] => {
    const checked = checkSources(sources, passages, [], new Map());
    const ok = checked.filter((s) => s.verified);
    return ok.map((s) => ({ ref: s.ref, locator: s.locator, quote: s.quote.trim() }));
  };
  const verifyText = (sources: AnswerSource[]) => {
    const ok = verify(sources);
    removed.quotes += sources.length - ok.length;
    return ok;
  };
  /** The source, when its quote is real and contains every number in the value. */
  const verifyValue = (value: string, source: AnswerSource): Source | null => {
    const s = verify([source])[0];
    const nums = numbersIn(value);
    const have = s ? numbersIn(s.quote) : [];
    return s && nums.length > 0 && nums.every((n) => have.includes(n)) ? s : null;
  };

  const figures: Figure[] = [];
  for (const f of raw.figures) {
    const s = verifyValue(f.value, f.source);
    if (s && f.label.trim()) figures.push({ label: cut(f.label, 160), value: cut(f.value, 60), period: cut(f.period, 60), ...s });
    else removed.figures++;
  }

  const sections: SnapshotContent["sections"] = [];
  for (const r of raw.sections) {
    const sources = verifyText(r.sources);
    if (!sources.length || !(r.topic in SNAPSHOT_TOPICS) || !r.headline.trim() || !r.text.trim()) {
      removed.sections++;
      continue;
    }
    let chart: InsightChart | null = null;
    if (r.chart) {
      const points = r.chart.points.map((p) => {
        const s = verifyValue(p.value, p.source);
        const value = Number(p.value.replace(/,/g, ""));
        return s && Number.isFinite(value) && value >= 0 ? { label: cut(p.label, 80), valueText: p.value.trim(), value, ...s } : null;
      });
      if (points.length >= 2 && points.every((p) => p !== null)) chart = { title: cut(r.chart.title, 200), unit: cut(r.chart.unit, 60), points };
      else removed.charts++;
    }
    sections.push({ topic: r.topic, headline: cut(r.headline, 300), text: cut(r.text, 3000), sources, chart });
  }
  const order = Object.keys(SNAPSHOT_TOPICS);
  sections.sort((a, b) => order.indexOf(a.topic) - order.indexOf(b.topic));

  let comparison: SnapshotContent["comparison"] = null;
  if (raw.comparison) {
    const { columns } = raw.comparison;
    const rows = raw.comparison.rows.map((r) => ({
      country: cut(r.country, 80),
      cells: columns.map((_, i) => {
        const c = r.cells[i];
        if (!c) return null;
        const s = verifyValue(c.value, c.source);
        if (!s) removed.cells++;
        return s ? { value: cut(c.value, 60), period: cut(c.period, 60), ...s } : null;
      }),
    }));
    if (rows.filter((r) => r.cells.some(Boolean)).length >= 2) comparison = { title: cut(raw.comparison.title, 200), note: cut(raw.comparison.note, 600), columns: columns.map((c) => cut(c, 80)), rows };
  }

  const considerations: SnapshotContent["considerations"] = [];
  for (const r of raw.considerations) {
    const sources = verifyText(r.sources);
    if (sources.length && r.text.trim()) considerations.push({ text: cut(r.text, 800), sources });
    else removed.considerations++;
  }

  const title = cut(raw.title, 300);
  const content: SnapshotContent = { bottomLine: cut(raw.bottomLine, 1500), figures, sections, comparison, considerations, gaps: raw.gaps.map((g) => cut(g, 500)).filter(Boolean) };
  if (!title || !content.bottomLine || !sections.length) return null;

  const warnings: string[] = [];
  const gone = [
    removed.quotes && plural(removed.quotes, "quote"),
    removed.figures && plural(removed.figures, "key figure"),
    removed.sections && plural(removed.sections, "section"),
    removed.charts && plural(removed.charts, "chart"),
    removed.cells && `${removed.cells} table value${removed.cells === 1 ? "" : "s"}`,
    removed.considerations && `${removed.considerations} point${removed.considerations === 1 ? "" : "s"} for decision`,
  ].filter(Boolean);
  if (gone.length) warnings.push(`Removed because the evidence doesn't confirm them: ${gone.join(", ")}. Read the main message again before publishing.`);
  const refs = snapshotDocRefs(content);
  if (refs.length < 3) warnings.push(`Draws on only ${plural(refs.length, "document")}.`);
  if (countries.length > 1) {
    const quotes = snapshotSources(content).map((s) => s.quote.toLowerCase());
    const silent = countries.filter((c) => !refs.some((r) => docCountry.get(r) === c) && !quotes.some((q) => q.includes(c.toLowerCase())));
    if (silent.length) warnings.push(`No evidence is cited for: ${silent.join(", ")}.`);
  }
  warnings.push(...numberWarnings(title, content));
  return { title, content, warnings };
}
