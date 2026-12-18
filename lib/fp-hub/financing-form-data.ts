/** Builds form initial values from stored rows or a validated evidence entry. Pure. */
import { parseMoney } from "./financing";
import type { FinInitial } from "@/components/fp-hub/FinancingForm";

const s = (v: unknown) => (v == null ? undefined : String(v));

/** Notes are stored as "Basis: …\n<notes>"; split them back for editing. */
export function splitNotes(notes: string | null): { basis?: string; notes?: string } {
  if (!notes) return {};
  const m = /^Basis: ([^\n]*)\n?([\s\S]*)$/.exec(notes);
  return m ? { basis: m[1], notes: m[2] || undefined } : { notes };
}

export function recordInitial(r: Record<string, unknown> & { notes: string | null }): FinInitial {
  const rateDate = r.exchangeRateDate instanceof Date ? r.exchangeRateDate.toISOString().slice(0, 10) : undefined;
  return {
    id: s(r.id),
    countryId: s(r.countryId),
    financialYearId: s(r.financialYearId),
    reportingPeriod: s(r.reportingPeriod),
    stage: s(r.stage),
    scope: s(r.scope),
    sourceId: s(r.sourceId),
    agentId: s(r.agentId),
    recipient: s(r.recipient),
    instrument: s(r.instrument),
    onBudget: r.onBudget === true ? "yes" : r.onBudget === false ? "no" : undefined,
    expenditureCategory: s(r.expenditureCategory),
    amount: s(r.originalAmount),
    currency: s(r.originalCurrency),
    convertedCurrency: s(r.convertedCurrency),
    exchangeRate: s(r.exchangeRate),
    exchangeRateDate: rateDate,
    exchangeRateSource: s(r.exchangeRateSource),
    documentId: s(r.documentId),
    locator: s(r.locator),
    extractId: s(r.extractId),
    ...splitNotes(r.notes),
  };
}

export function requirementInitial(q: Record<string, unknown> & { notes: string | null }): FinInitial {
  return {
    id: s(q.id),
    countryId: s(q.countryId),
    financialYearId: s(q.financialYearId),
    reportingPeriod: s(q.reportingPeriod),
    scope: s(q.scope),
    description: s(q.description),
    amount: s(q.amount),
    currency: s(q.currency),
    costingBasis: s(q.costingBasis),
    documentId: s(q.documentId),
    locator: s(q.locator),
    extractId: s(q.extractId),
    ...splitNotes(q.notes),
  };
}

/** Pre-fill only what the evidence states. Period goes to "as reported"; the analyst may pick a defined year instead. */
export function evidenceInitial(e: { id: string; kind: string; countryId: string | null; documentId: string; locator: string; value: Record<string, string | null> }): FinInitial {
  const v = e.value;
  const amt = v.amount ? parseMoney(v.amount) : null;
  return {
    extractId: e.id,
    countryId: e.countryId ?? undefined,
    documentId: e.documentId,
    locator: e.locator,
    amount: amt && amt.ok ? amt.value : undefined,
    currency: v.currency ?? undefined,
    stage: v.stage ?? undefined,
    scope: v.scope ?? undefined,
    reportingPeriod: v.period ?? undefined,
  };
}
