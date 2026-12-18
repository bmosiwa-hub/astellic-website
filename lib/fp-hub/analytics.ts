/**
 * Financing analytics for one country, scope, period and currency (server only).
 * All arithmetic is in calculations.ts; this file loads validated rows and
 * runs the indicators. Nothing is defaulted silently: a missing choice means
 * the indicator says what it needs.
 */
import { fpDb as prisma } from "@/lib/fp-hub/db";
import {
  allocationExpenditureDifference,
  budgetExecutionRate,
  budgetReleaseRate,
  compositionBySource,
  domesticShare,
  donorConcentration,
  externalShare,
  financingGap,
  trend,
  undisbursedCommitments,
  type CalcRecord,
  type CalcResult,
  type FinancingStage,
} from "./calculations";
import { STAGE_LABELS } from "./constants";
import { periodOf, toCalcRecord, toCalcRequirement } from "./financing";

export const STAGES = Object.keys(STAGE_LABELS) as FinancingStage[];

export interface AnalyticsQuery {
  countryId: string;
  scope: string;
  period: string;
  currency: string; // "" = as reported
  gapStage: string; // "" = not chosen
}

export async function loadAnalytics(q: AnalyticsQuery) {
  const [records, requirements, years] = await Promise.all([
    prisma.fpFinancingRecord.findMany({
      where: { countryId: q.countryId, status: { notIn: ["REJECTED", "SUPERSEDED"] } },
      include: { financialYear: { select: { label: true, startDate: true } }, source: { select: { name: true, isDomestic: true, sourceType: true } } },
    }),
    prisma.fpFinancingRequirement.findMany({
      where: { countryId: q.countryId, status: { notIn: ["REJECTED", "SUPERSEDED"] } },
      include: { financialYear: { select: { label: true, startDate: true } } },
    }),
    prisma.fpFinancialYear.findMany({ where: { countryId: q.countryId }, orderBy: { startDate: "asc" }, select: { label: true } }),
  ]);
  const refs: Record<string, string> = {};
  for (const r of records) refs[r.id] = r.ref;
  for (const r of requirements) refs[r.id] = r.ref;

  // Periods: defined financial years in date order, then reported periods alphabetically.
  const seen = new Set([...records.map(periodOf), ...requirements.map(periodOf)]);
  const periods = [...years.map((y) => y.label).filter((l) => seen.has(l)), ...[...seen].filter((p) => !years.some((y) => y.label === p)).sort()];
  const scopes = [...new Set(records.map((r) => r.scope as string).concat(requirements.map((r) => r.scope)))];
  const currencies = [...new Set(records.flatMap((r) => [r.originalCurrency, r.convertedCurrency].filter((c): c is string => !!c)))].sort();

  const all: CalcRecord[] = records.map(toCalcRecord);
  const inScope = all.filter((r) => r.scope === q.scope);
  const set = inScope.filter((r) => r.period === q.period);
  const opts = { currency: q.currency || undefined };
  const pendingInSet = set.filter((r) => r.status === "PENDING_REVIEW" || r.status === "REQUIRES_VALIDATION").length;

  const results: Array<{ key: string; group: string; result: CalcResult }> = [];
  const push = (group: string, key: string, result: CalcResult) => results.push({ key, group, result });
  if (q.period && q.scope) {
    push("Budget execution", "exec-approved", budgetExecutionRate(set, "APPROVED_ALLOCATION", opts));
    push("Budget execution", "exec-revised", budgetExecutionRate(set, "REVISED_ALLOCATION", opts));
    push("Budget execution", "release", budgetReleaseRate(set, opts));
    push("Budget execution", "unspent", allocationExpenditureDifference(set, "APPROVED_ALLOCATION", opts));
    push("Financing composition", "domestic", domesticShare(set, opts));
    push("Financing composition", "external", externalShare(set, opts));
    push("Sustainability", "hhi", donorConcentration(set, "EXPENDITURE", opts));
    push("Sustainability", "undisbursed", undisbursedCommitments(set, opts));
    if (q.gapStage && STAGES.includes(q.gapStage as FinancingStage)) {
      const reqs = requirements.map(toCalcRequirement).filter((r) => r.scope === q.scope && r.period === q.period);
      push("Financing gap", "gap", financingGap(reqs, set, [q.gapStage as FinancingStage], opts));
    }
  }

  const composition = q.period && q.scope ? STAGES.map((stage) => ({ stage, ...compositionBySource(set, stage, opts) })).filter((c) => c.result.denominator?.recordIds.length) : [];
  const trends = q.scope ? STAGES.map((stage) => ({ stage, points: trend(inScope, periods, stage, () => true, opts) })) : [];

  const trendCurrencies = q.currency ? [q.currency] : [...new Set(inScope.filter((r) => r.status === "APPROVED" || r.status === "AMENDED").map((r) => r.originalCurrency))].sort();

  return { trendCurrencies, periods, scopes, currencies, refs, results, composition, trends, pendingInSet, hasRequirements: requirements.length > 0 };
}
export type Analytics = Awaited<ReturnType<typeof loadAnalytics>>;
