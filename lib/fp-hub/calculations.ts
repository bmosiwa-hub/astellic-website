/**
 * FP Financing Hub — financing calculations.
 *
 * Pure functions, no I/O. Every result carries:
 *   • the value, or null when it cannot honestly be calculated;
 *   • the numerator and denominator, each with its definition and the ids of
 *     the records behind it (so the UI can show "the records behind this number");
 *   • the scope, period and currency the figure is valid for;
 *   • the reasons it could not be calculated, or caveats when it could.
 *
 * Rules (see docs/fp-hub/CALCULATIONS.md):
 *   1. Only validated records (APPROVED / AMENDED) are used unless the caller
 *      explicitly asks to include unvalidated ones; the result is then flagged.
 *   2. Records are only summed or divided when they share country, period,
 *      scope and currency. Anything else returns NOT_COMPARABLE, never a number.
 *   3. Financing stages are never mixed: each formula names the stage(s) it uses.
 *   4. A missing figure is missing (null), never zero.
 *   5. Currency: either every record is in the same reported currency, or the
 *      caller asks for a converted currency and every record has an explicit
 *      conversion into it. No silent conversion.
 *
 * Money is summed as integer minor units (BigInt) to avoid float drift.
 */

export type FinancingStage =
  | "COMMITMENT"
  | "APPROVED_ALLOCATION"
  | "REVISED_ALLOCATION"
  | "RELEASE"
  | "EXPENDITURE";

export type ValidationStatus =
  | "PENDING_REVIEW"
  | "APPROVED"
  | "AMENDED"
  | "REJECTED"
  | "REQUIRES_VALIDATION"
  | "SUPERSEDED";

/** The subset of a financing record the calculations need. Amounts are decimal strings. */
export interface CalcRecord {
  id: string;
  ref?: string;
  countryId: string;
  /** Financial-year id, or the period as reported when no FY applies. */
  period: string;
  stage: FinancingStage;
  scope: string;
  sourceId: string;
  sourceName?: string;
  /** Government (public domestic) money. Drives the domestic share. */
  isDomestic: boolean;
  /** External (donor) money. Defaults to !isDomestic; set it explicitly so household or
   *  domestic private money counts as neither domestic-government nor external. */
  isExternal?: boolean;
  originalAmount: string;
  originalCurrency: string;
  convertedAmount?: string | null;
  convertedCurrency?: string | null;
  status: ValidationStatus;
}

export interface CalcRequirement {
  id: string;
  countryId: string;
  period: string;
  scope: string;
  amount: string;
  currency: string;
  status: ValidationStatus;
}

export interface CalcOptions {
  /** Use converted amounts in this currency instead of reported amounts. */
  currency?: string;
  /** Include records not yet validated (result is flagged UNVALIDATED_INPUTS). */
  includeUnvalidated?: boolean;
}

export type CalcStatus = "OK" | "NO_DATA" | "NOT_COMPARABLE" | "ZERO_DENOMINATOR";

export interface Term {
  label: string;
  definition: string;
  /** Decimal string in `currency`, or null when there is no data. */
  amount: string | null;
  recordIds: string[];
}

export interface CalcResult {
  indicator: string;
  formula: string;
  status: CalcStatus;
  /** Percentage or amount (decimal string); null unless status is OK. */
  value: string | null;
  unit: "%" | "amount" | "index";
  numerator?: Term;
  denominator?: Term;
  countryId?: string;
  period?: string;
  scope?: string;
  currency?: string;
  usesUnvalidatedData: boolean;
  /** Why it can't be calculated (status ≠ OK). */
  problems: string[];
  /** Caveats that apply even when status is OK. */
  caveats: string[];
}

export const VALIDATED: ValidationStatus[] = ["APPROVED", "AMENDED"];
const EXCLUDED_ALWAYS: ValidationStatus[] = ["REJECTED", "SUPERSEDED"];

// ── Money helpers ─────────────────────────────────────────────────────────────

const SCALE = BigInt(100); // 2 decimal places

/** "1234.5" → BigInt(123450). Throws on malformed input rather than guessing. */
export function toMinor(amount: string): bigint {
  const s = amount.trim();
  const m = /^(-?)(\d+)(?:\.(\d{1,2})\d*)?$/.exec(s);
  if (!m) throw new Error(`Invalid amount: "${amount}"`);
  const [, sign, whole, frac = ""] = m;
  const v = BigInt(whole) * SCALE + BigInt((frac + "00").slice(0, 2));
  return sign ? -v : v;
}

export function fromMinor(v: bigint): string {
  const neg = v < BigInt(0);
  const a = neg ? -v : v;
  const whole = a / SCALE;
  const frac = (a % SCALE).toString().padStart(2, "0");
  return `${neg ? "-" : ""}${whole}.${frac}`;
}

/** num / den × 100, rounded half-up to `dp` places, as a string. */
export function percent(num: bigint, den: bigint, dp = 1): string {
  if (den === BigInt(0)) throw new Error("Division by zero");
  const factor = BigInt(10) ** BigInt(dp);
  const scaled = num * BigInt(100) * factor;
  const neg = scaled < BigInt(0) !== den < BigInt(0);
  const absQ = (abs(scaled) * BigInt(2) + abs(den)) / (abs(den) * BigInt(2)); // round half up
  const q = neg ? -absQ : absQ;
  const whole = abs(q) / factor;
  const frac = (abs(q) % factor).toString().padStart(dp, "0");
  return `${q < BigInt(0) ? "-" : ""}${whole}${dp > 0 ? "." + frac : ""}`;
}

function abs(v: bigint): bigint {
  return v < BigInt(0) ? -v : v;
}

// ── Selection and comparability ───────────────────────────────────────────────

export interface Selection<T> {
  used: T[];
  excludedUnvalidated: T[];
}

/** Drops rejected/superseded rows always, and unvalidated rows unless asked. */
export function selectUsable<T extends { status: ValidationStatus }>(
  rows: T[],
  includeUnvalidated = false,
): Selection<T> {
  const used: T[] = [];
  const excludedUnvalidated: T[] = [];
  for (const r of rows) {
    if (EXCLUDED_ALWAYS.includes(r.status)) continue;
    if (VALIDATED.includes(r.status) || includeUnvalidated) used.push(r);
    else excludedUnvalidated.push(r);
  }
  return { used, excludedUnvalidated };
}

/** Amount of a record in the requested currency, or a reason it has none. */
export function amountIn(
  r: Pick<CalcRecord, "originalAmount" | "originalCurrency" | "convertedAmount" | "convertedCurrency" | "id" | "ref">,
  currency?: string,
): { minor: bigint; currency: string } | { error: string } {
  if (!currency || currency === r.originalCurrency) {
    return { minor: toMinor(r.originalAmount), currency: r.originalCurrency };
  }
  if (r.convertedCurrency === currency && r.convertedAmount != null) {
    return { minor: toMinor(r.convertedAmount), currency };
  }
  return {
    error: `${r.ref ?? r.id} is reported in ${r.originalCurrency} and has no recorded conversion to ${currency}`,
  };
}

/**
 * Checks that a set of records can be added together: one country, one period,
 * one scope, one currency (after any explicit conversion). Returns the problems.
 */
export function comparabilityProblems(
  rows: Array<Pick<CalcRecord, "countryId" | "period" | "scope">>,
  currencies: string[],
): string[] {
  const problems: string[] = [];
  const distinct = (xs: string[]) => [...new Set(xs)];
  const c = distinct(rows.map((r) => r.countryId));
  const p = distinct(rows.map((r) => r.period));
  const s = distinct(rows.map((r) => r.scope));
  const cur = distinct(currencies);
  if (c.length > 1) problems.push(`Records come from ${c.length} countries; they are not added together.`);
  if (p.length > 1) problems.push(`Records cover ${p.length} different periods (${p.join(", ")}); they are not added together.`);
  if (s.length > 1) problems.push(`Records have different scopes (${s.join(", ")}); they are not added together.`);
  if (cur.length > 1) problems.push(`Records are in different currencies (${cur.join(", ")}) with no common conversion.`);
  return problems;
}

interface Summed {
  term: Term;
  minor: bigint | null;
  currency?: string;
  problems: string[];
  usedUnvalidated: boolean;
  excludedUnvalidated: number;
}

function sumTerm(
  label: string,
  definition: string,
  rows: CalcRecord[],
  opts: CalcOptions,
): Summed {
  const { used, excludedUnvalidated } = selectUsable(rows, opts.includeUnvalidated);
  const problems: string[] = [];
  const currencies: string[] = [];
  let total = BigInt(0);
  for (const r of used) {
    const a = amountIn(r, opts.currency);
    if ("error" in a) problems.push(a.error);
    else {
      total += a.minor;
      currencies.push(a.currency);
    }
  }
  problems.push(...comparabilityProblems(used, currencies));
  const usedUnvalidated = used.some((r) => !VALIDATED.includes(r.status));
  const ok = used.length > 0 && problems.length === 0;
  return {
    term: { label, definition, amount: ok ? fromMinor(total) : null, recordIds: used.map((r) => r.id) },
    minor: ok ? total : null,
    currency: currencies[0],
    problems,
    usedUnvalidated,
    excludedUnvalidated: excludedUnvalidated.length,
  };
}

function base(indicator: string, formula: string, unit: CalcResult["unit"]): CalcResult {
  return { indicator, formula, status: "NO_DATA", value: null, unit, usesUnvalidatedData: false, problems: [], caveats: [] };
}

/** Shared numerator/denominator ratio with all the checks. */
function ratio(
  indicator: string,
  formula: string,
  num: Summed,
  den: Summed,
  numRows: CalcRecord[],
  denRows: CalcRecord[],
): CalcResult {
  const res = base(indicator, formula, "%");
  res.numerator = num.term;
  res.denominator = den.term;
  res.usesUnvalidatedData = num.usedUnvalidated || den.usedUnvalidated;
  const excluded = num.excludedUnvalidated + den.excludedUnvalidated;
  if (excluded > 0) {
    res.caveats.push(`${excluded} record(s) awaiting validation were left out.`);
  }
  if (res.usesUnvalidatedData) {
    res.caveats.push("Includes figures that have not been validated. Not for citation as a verified figure.");
  }

  if (num.term.recordIds.length === 0 || den.term.recordIds.length === 0) {
    res.status = "NO_DATA";
    if (num.term.recordIds.length === 0) res.problems.push(`No usable records for the numerator (${num.term.label}).`);
    if (den.term.recordIds.length === 0) res.problems.push(`No usable records for the denominator (${den.term.label}).`);
    return res;
  }
  const cross = comparabilityProblems(
    [...selectUsable(numRows, true).used, ...selectUsable(denRows, true).used].filter((r) =>
      [...num.term.recordIds, ...den.term.recordIds].includes(r.id),
    ),
    [num.currency, den.currency].filter((c): c is string => !!c),
  );
  const problems = [...num.problems, ...den.problems, ...cross.map((p) => `Numerator and denominator: ${p}`)];
  if (problems.length > 0 || num.minor === null || den.minor === null) {
    res.status = "NOT_COMPARABLE";
    res.problems.push(...new Set(problems));
    return res;
  }
  if (den.minor === BigInt(0)) {
    res.status = "ZERO_DENOMINATOR";
    res.problems.push(`The denominator (${den.term.label}) is zero.`);
    return res;
  }
  const first = selectUsable(denRows, res.usesUnvalidatedData).used[0];
  res.status = "OK";
  res.value = percent(num.minor, den.minor);
  res.countryId = first.countryId;
  res.period = first.period;
  res.scope = first.scope;
  res.currency = den.currency;
  return res;
}

/** External (donor) money; see CalcRecord.isExternal. */
export const isExt = (r: Pick<CalcRecord, "isDomestic" | "isExternal">): boolean => r.isExternal ?? !r.isDomestic;

const byStage = (rows: CalcRecord[], ...stages: FinancingStage[]) => rows.filter((r) => stages.includes(r.stage));

// ── B. Budget execution ───────────────────────────────────────────────────────

/**
 * Budget execution rate = actual expenditure / approved (or revised) allocation × 100.
 * Pass one country, one period, one scope. `basis` picks the allocation stage.
 */
export function budgetExecutionRate(
  rows: CalcRecord[],
  basis: "APPROVED_ALLOCATION" | "REVISED_ALLOCATION" = "APPROVED_ALLOCATION",
  opts: CalcOptions = {},
): CalcResult {
  const numRows = byStage(rows, "EXPENDITURE");
  const denRows = byStage(rows, basis);
  const basisLabel = basis === "APPROVED_ALLOCATION" ? "approved allocation" : "revised allocation";
  const num = sumTerm("Actual expenditure", "Sum of records with stage EXPENDITURE", numRows, opts);
  const den = sumTerm(
    `${basisLabel[0].toUpperCase()}${basisLabel.slice(1)}`,
    `Sum of records with stage ${basis}`,
    denRows,
    opts,
  );
  return ratio("Budget execution rate", `Actual expenditure ÷ ${basisLabel} × 100`, num, den, numRows, denRows);
}

/** Budget release rate = actual releases / approved allocation × 100. */
export function budgetReleaseRate(rows: CalcRecord[], opts: CalcOptions = {}): CalcResult {
  const numRows = byStage(rows, "RELEASE");
  const denRows = byStage(rows, "APPROVED_ALLOCATION");
  const num = sumTerm("Releases", "Sum of records with stage RELEASE", numRows, opts);
  const den = sumTerm("Approved allocation", "Sum of records with stage APPROVED_ALLOCATION", denRows, opts);
  return ratio("Budget release rate", "Releases ÷ approved allocation × 100", num, den, numRows, denRows);
}

/** Approved (or revised) allocation minus actual expenditure, as an amount. */
export function allocationExpenditureDifference(
  rows: CalcRecord[],
  basis: "APPROVED_ALLOCATION" | "REVISED_ALLOCATION" = "APPROVED_ALLOCATION",
  opts: CalcOptions = {},
): CalcResult {
  const r = budgetExecutionRate(rows, basis, opts);
  const res: CalcResult = { ...r, indicator: "Allocation not spent", formula: `${basis === "APPROVED_ALLOCATION" ? "Approved" : "Revised"} allocation − actual expenditure`, unit: "amount", value: null };
  if (r.status === "OK" || r.status === "ZERO_DENOMINATOR") {
    if (r.numerator?.amount != null && r.denominator?.amount != null) {
      res.status = "OK";
      res.problems = [];
      res.value = fromMinor(toMinor(r.denominator.amount) - toMinor(r.numerator.amount));
    }
  }
  return res;
}

// ── A. Financing composition ──────────────────────────────────────────────────

/**
 * Domestic (government) share = domestic FP expenditure / total comparable FP expenditure × 100.
 * Uses EXPENDITURE only: shares of mixed stages are meaningless.
 */
export function domesticShare(rows: CalcRecord[], opts: CalcOptions = {}): CalcResult {
  const all = byStage(rows, "EXPENDITURE");
  const dom = all.filter((r) => r.isDomestic);
  const num = sumTerm("Domestic expenditure", "EXPENDITURE records from domestic (government) sources", dom, opts);
  const den = sumTerm("Total comparable expenditure", "All EXPENDITURE records, same country, period, scope and currency", all, opts);
  const res = ratio("Domestic financing share", "Domestic FP expenditure ÷ total comparable FP expenditure × 100", num, den, dom, all);
  if (num.term.recordIds.length === 0 && den.minor !== null && den.minor !== BigInt(0)) {
    // Known total and no domestic records: report it but flag, since absence may be a data gap.
    res.caveats.push("No domestic expenditure records were found. This may be a data gap rather than zero spending.");
  }
  res.caveats.push(...completenessCaveat(all));
  return res;
}

export function externalShare(rows: CalcRecord[], opts: CalcOptions = {}): CalcResult {
  const all = byStage(rows, "EXPENDITURE");
  const ext = all.filter(isExt);
  const num = sumTerm("External expenditure", "EXPENDITURE records from external sources", ext, opts);
  const den = sumTerm("Total comparable expenditure", "All EXPENDITURE records, same country, period, scope and currency", all, opts);
  const res = ratio("External financing share", "External FP expenditure ÷ total comparable FP expenditure × 100", num, den, ext, all);
  res.caveats.push(...completenessCaveat(all));
  return res;
}

function completenessCaveat(rows: CalcRecord[]): string[] {
  const hasDom = rows.some((r) => r.isDomestic);
  const hasExt = rows.some(isExt);
  if (hasDom && hasExt) return [];
  return ["The total only contains " + (hasDom ? "domestic" : hasExt ? "external" : "no") + " sources, so the share may be overstated."];
}

/** Breakdown by source for one comparable set (country/period/scope/stage/currency). */
export function compositionBySource(
  rows: CalcRecord[],
  stage: FinancingStage,
  opts: CalcOptions = {},
): { result: CalcResult; parts: Array<{ sourceId: string; sourceName?: string; isDomestic: boolean; amount: string; sharePct: string; recordIds: string[] }> } {
  const staged = byStage(rows, stage);
  const total = sumTerm(`Total ${stage}`, `All ${stage} records`, staged, opts);
  const res = base(`Financing by source (${stage})`, "Each source's amount ÷ total × 100", "%");
  res.denominator = total.term;
  res.usesUnvalidatedData = total.usedUnvalidated;
  if (total.term.recordIds.length === 0) {
    res.problems.push("No usable records.");
    return { result: res, parts: [] };
  }
  if (total.minor === null) {
    res.status = "NOT_COMPARABLE";
    res.problems.push(...total.problems);
    return { result: res, parts: [] };
  }
  if (total.minor === BigInt(0)) {
    res.status = "ZERO_DENOMINATOR";
    return { result: res, parts: [] };
  }
  const used = selectUsable(staged, opts.includeUnvalidated).used;
  const groups = new Map<string, CalcRecord[]>();
  for (const r of used) groups.set(r.sourceId, [...(groups.get(r.sourceId) ?? []), r]);
  const parts = [...groups.entries()].map(([sourceId, rs]) => {
    const m = rs.reduce((acc, r) => acc + (amountIn(r, opts.currency) as { minor: bigint }).minor, BigInt(0));
    return {
      sourceId,
      sourceName: rs[0].sourceName,
      isDomestic: rs[0].isDomestic,
      amount: fromMinor(m),
      sharePct: percent(m, total.minor as bigint),
      recordIds: rs.map((r) => r.id),
    };
  });
  parts.sort((a, b) => Number(toMinor(b.amount) - toMinor(a.amount)));
  res.status = "OK";
  res.value = "100.0";
  res.countryId = used[0].countryId;
  res.period = used[0].period;
  res.scope = used[0].scope;
  res.currency = total.currency;
  return { result: res, parts };
}

// ── D. Sustainability ─────────────────────────────────────────────────────────

/**
 * Donor concentration among external sources: Herfindahl–Hirschman index
 * (0–10,000) and the largest donor's share. Uses one stage, given explicitly.
 */
export function donorConcentration(
  rows: CalcRecord[],
  stage: FinancingStage = "EXPENDITURE",
  opts: CalcOptions = {},
): CalcResult & { topSourceId?: string; topSharePct?: string } {
  const external = rows.filter(isExt);
  const { result, parts } = compositionBySource(external, stage, opts);
  const res: CalcResult & { topSourceId?: string; topSharePct?: string } = {
    ...result,
    indicator: "Donor concentration (HHI)",
    formula: "Σ (each external source's share of external financing, in %)²; 10,000 = a single donor",
    unit: "index",
    value: null,
  };
  if (result.status !== "OK") return res;
  const hhi = parts.reduce((acc, p) => acc + Number(p.sharePct) ** 2, 0);
  res.value = Math.round(hhi).toString();
  res.topSourceId = parts[0]?.sourceId;
  res.topSharePct = parts[0]?.sharePct;
  if (parts.length === 1) res.caveats.push("Only one external source is recorded.");
  return res;
}

/** A time series of one stage and scope. Years with no data are null, never zero. */
export function trend(
  rows: CalcRecord[],
  periods: string[],
  stage: FinancingStage,
  filter: (r: CalcRecord) => boolean = () => true,
  opts: CalcOptions = {},
): Array<{ period: string; amount: string | null; status: CalcStatus; recordIds: string[]; problems: string[] }> {
  return periods.map((period) => {
    const rs = rows.filter((r) => r.period === period && r.stage === stage && filter(r));
    const s = sumTerm(period, `${stage} in ${period}`, rs, opts);
    const status: CalcStatus = s.term.recordIds.length === 0 ? "NO_DATA" : s.minor === null ? "NOT_COMPARABLE" : "OK";
    return { period, amount: s.term.amount, status, recordIds: s.term.recordIds, problems: s.problems };
  });
}

// ── C. Financing gaps ─────────────────────────────────────────────────────────

/**
 * Financing gap = total costed requirement − confirmed financing.
 *
 * "Confirmed financing" must be named by the caller as one stage (e.g.
 * APPROVED_ALLOCATION for government plus COMMITMENT for partners would be two
 * stages — pass `confirmedStages` explicitly and the result records it).
 * Records of different stages for the same source would double count; this is
 * rejected.
 */
export function financingGap(
  requirements: CalcRequirement[],
  rows: CalcRecord[],
  confirmedStages: FinancingStage[],
  opts: CalcOptions = {},
): CalcResult {
  const res = base(
    "Financing gap",
    `Total costed requirement − confirmed financing (stages counted as confirmed: ${confirmedStages.join(", ")})`,
    "amount",
  );
  const reqSel = selectUsable(requirements, opts.includeUnvalidated);
  const reqUsed = reqSel.used;
  const confirmedRows = byStage(rows, ...confirmedStages);

  // Double counting guard: one source counted at two stages.
  const usedConfirmed = selectUsable(confirmedRows, opts.includeUnvalidated).used;
  const stagesBySource = new Map<string, Set<string>>();
  for (const r of usedConfirmed) {
    stagesBySource.set(r.sourceId, (stagesBySource.get(r.sourceId) ?? new Set()).add(r.stage));
  }
  const doubled = [...stagesBySource.entries()].filter(([, s]) => s.size > 1);
  if (doubled.length > 0) {
    res.status = "NOT_COMPARABLE";
    res.problems.push(
      `${doubled.length} source(s) appear at more than one stage (${doubled.map(([id, s]) => `${usedConfirmed.find((r) => r.sourceId === id)?.sourceName ?? id}: ${[...s].join(" + ")}`).join("; ")}); counting both would double count.`,
    );
  }

  const reqAsRecords: CalcRecord[] = reqUsed.map((q) => ({
    id: q.id,
    countryId: q.countryId,
    period: q.period,
    scope: q.scope,
    stage: "COMMITMENT",
    sourceId: "requirement",
    isDomestic: false,
    originalAmount: q.amount,
    originalCurrency: q.currency,
    status: q.status,
  }));
  const req = sumTerm("Costed requirement", "Sum of costed financing requirements", reqAsRecords, { ...opts, includeUnvalidated: true });
  const conf = sumTerm("Confirmed financing", `Sum of records at stage(s) ${confirmedStages.join(", ")}`, confirmedRows, opts);
  res.numerator = req.term;
  res.denominator = conf.term; // shown as the subtracted term
  res.usesUnvalidatedData = conf.usedUnvalidated || reqUsed.some((q) => !VALIDATED.includes(q.status));
  if (reqSel.excludedUnvalidated.length + conf.excludedUnvalidated > 0) {
    res.caveats.push(`${reqSel.excludedUnvalidated.length + conf.excludedUnvalidated} record(s) awaiting validation were left out.`);
  }
  if (req.term.recordIds.length === 0) {
    res.problems.push("No costed requirement is recorded for this country, period and scope.");
    return res;
  }
  const cross = comparabilityProblems(
    [...reqAsRecords, ...usedConfirmed],
    [req.currency, conf.currency].filter((c): c is string => !!c),
  );
  const problems = [...req.problems, ...conf.problems, ...cross];
  if (problems.length > 0 || res.status === "NOT_COMPARABLE") {
    res.status = "NOT_COMPARABLE";
    res.problems.push(...new Set(problems));
    return res;
  }
  if (conf.term.recordIds.length === 0) {
    res.caveats.push("No confirmed financing is recorded; the gap equals the full requirement. Check for missing data.");
  }
  res.status = "OK";
  res.value = fromMinor((req.minor as bigint) - (conf.minor ?? BigInt(0)));
  res.countryId = reqUsed[0].countryId;
  res.period = reqUsed[0].period;
  res.scope = reqUsed[0].scope;
  res.currency = req.currency;
  return res;
}

/** Commitments not yet disbursed = commitments − releases, per source, same set. */
export function undisbursedCommitments(rows: CalcRecord[], opts: CalcOptions = {}): CalcResult {
  const c = byStage(rows, "COMMITMENT");
  const d = byStage(rows, "RELEASE");
  const num = sumTerm("Commitments", "Records with stage COMMITMENT", c, opts);
  const den = sumTerm("Releases / disbursements", "Records with stage RELEASE", d, opts);
  const res = base("Commitments not yet disbursed", "Commitments − releases (same sources, period, scope)", "amount");
  res.numerator = num.term;
  res.denominator = den.term;
  res.usesUnvalidatedData = num.usedUnvalidated || den.usedUnvalidated;
  if (num.term.recordIds.length === 0) {
    res.problems.push("No commitments recorded.");
    return res;
  }
  const commitSources = new Set(selectUsable(c, opts.includeUnvalidated).used.map((r) => r.sourceId));
  const strayReleases = selectUsable(d, opts.includeUnvalidated).used.filter((r) => !commitSources.has(r.sourceId));
  if (strayReleases.length) {
    res.caveats.push(`${strayReleases.length} release record(s) have no matching commitment and were not subtracted.`);
  }
  const matched = sumTerm("Releases / disbursements", "RELEASE records from sources with a commitment", d.filter((r) => commitSources.has(r.sourceId)), opts);
  res.denominator = matched.term;
  const problems = [...num.problems, ...matched.problems];
  if (problems.length || num.minor === null) {
    res.status = "NOT_COMPARABLE";
    res.problems.push(...problems);
    return res;
  }
  if (matched.term.recordIds.length && matched.currency !== num.currency) {
    res.status = "NOT_COMPARABLE";
    res.problems.push("Commitments and releases are in different currencies.");
    return res;
  }
  res.status = "OK";
  res.value = fromMinor(num.minor - (matched.minor ?? BigInt(0)));
  res.currency = num.currency;
  return res;
}

// ── E. Efficiency ─────────────────────────────────────────────────────────────

/**
 * Cost per couple-year of protection = FP expenditure / CYP, same period.
 * `cyp` must be a validated observation for the same country and period.
 */
export function costPerCyp(
  rows: CalcRecord[],
  cyp: { value: string; period: string; countryId: string; status: ValidationStatus; id: string } | null,
  opts: CalcOptions = {},
): CalcResult {
  const res = base("Cost per CYP", "FP expenditure ÷ couple-years of protection", "amount");
  const exp = sumTerm("FP expenditure", "EXPENDITURE records", byStage(rows, "EXPENDITURE"), opts);
  res.numerator = exp.term;
  if (!cyp) {
    res.problems.push("No CYP figure recorded for this period.");
    return res;
  }
  res.denominator = { label: "Couple-years of protection", definition: "CYP observation", amount: cyp.value, recordIds: [cyp.id] };
  if (!VALIDATED.includes(cyp.status) && !opts.includeUnvalidated) {
    res.problems.push("The CYP figure is not validated.");
    return res;
  }
  if (exp.minor === null) {
    res.status = exp.term.recordIds.length ? "NOT_COMPARABLE" : "NO_DATA";
    res.problems.push(...exp.problems);
    return res;
  }
  const used = selectUsable(byStage(rows, "EXPENDITURE"), opts.includeUnvalidated).used;
  if (used[0].period !== cyp.period || used[0].countryId !== cyp.countryId) {
    res.status = "NOT_COMPARABLE";
    res.problems.push(`Expenditure period (${used[0].period}) and CYP period (${cyp.period}) differ.`);
    return res;
  }
  const cypMinor = toMinor(cyp.value);
  if (cypMinor === BigInt(0)) {
    res.status = "ZERO_DENOMINATOR";
    return res;
  }
  // amount per CYP, 2 dp, half-up
  const q = (exp.minor * SCALE * BigInt(2) + cypMinor) / (cypMinor * BigInt(2));
  res.status = "OK";
  res.value = fromMinor(q);
  res.currency = exp.currency;
  res.period = cyp.period;
  res.caveats.push("Scope of expenditure must match the services that generated the CYP; check before citing.");
  return res;
}

/** Exact thousands grouping of a decimal string (no float conversion). */
function groupDigits(v: string): string {
  const neg = v.startsWith("-");
  const [w, f = ""] = v.replace(/^-/, "").split(".");
  return `${neg ? "−" : ""}${w.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${f.padEnd(2, "0").slice(0, 2)}`;
}

/** Human-readable status for UI and reports. Never shows a number that isn't OK. */
export function displayValue(r: CalcResult): string {
  switch (r.status) {
    case "OK":
      return r.unit === "%" ? `${r.value}%` : r.unit === "amount" ? `${r.currency ?? ""} ${groupDigits(r.value ?? "0")}`.trim() : (r.value ?? "");
    case "NO_DATA":
      return "Data not available";
    case "NOT_COMPARABLE":
      return "Not comparable";
    case "ZERO_DENOMINATOR":
      return "Not calculable (zero denominator)";
  }
}
