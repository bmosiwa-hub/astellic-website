/**
 * Financing records: pure rules (no I/O), unit-tested.
 *
 *  - Amounts are stored as reported (2 decimals max); nothing is rounded on entry.
 *  - A conversion is optional, explicit and complete: rate, date and source.
 *    The converted amount is derived exactly (half-up to 2 decimals).
 *  - Four-eyes: nobody approves a record they created or edited.
 *  - Approved records are never edited: a correction is a new version that
 *    replaces the old one only when it is itself approved.
 */
import { normaliseAmount } from "./amounts";
import type { CalcRecord, CalcRequirement, FinancingStage, ValidationStatus } from "./calculations";

export const REQUIREMENT_KINDS = ["COSTED_REQUIREMENT", "FUNDING_GAP"];

/** "1,234.5" → "1234.50"; null if unreadable or more than 2 decimals (which would need rounding). */
export function parseMoney(raw: string): { ok: true; value: string } | { ok: false; error: string } {
  const n = normaliseAmount(raw);
  if (n === null) return { ok: false, error: `“${raw}” isn't a number we can read unambiguously.` };
  const [w, f = ""] = n.replace(/^-/, "").split(".");
  if (f.length > 2) return { ok: false, error: `“${raw}” has more than 2 decimal places. Record it as the source prints it in a larger unit, or check the figure.` };
  if (w.length > 18) return { ok: false, error: "That amount is too large to store." };
  return { ok: true, value: `${n.startsWith("-") ? "-" : ""}${w}.${f.padEnd(2, "0")}` };
}

/** amount × rate, exact, rounded half-up to 2 decimals. Rate up to 8 decimals. */
export function convertAmount(amount: string, rate: string): string {
  const [rw, rf = ""] = rate.split(".");
  if (!/^\d+$/.test(rw) || !/^\d*$/.test(rf) || rf.length > 8) throw new Error("Invalid rate");
  const rateScaled = BigInt(rw + rf.padEnd(8, "0")); // rate × 1e8
  const neg = amount.startsWith("-");
  const [aw, af = ""] = amount.replace(/^-/, "").split(".");
  const amtMinor = BigInt(aw + af.padEnd(2, "0").slice(0, 2)); // amount × 100
  const prod = amtMinor * rateScaled; // × 1e10
  const q = (prod + BigInt(50_000_000)) / BigInt(100_000_000); // → × 100, half-up
  const s = q.toString().padStart(3, "0");
  return `${neg && q !== BigInt(0) ? "-" : ""}${s.slice(0, -2)}.${s.slice(-2)}`;
}

export function parseRate(raw: string): string | null {
  const s = raw.trim().replace(/,/g, "");
  if (!/^\d+(\.\d{1,8})?$/.test(s) || /^0+(\.0+)?$/.test(s)) return null;
  return s;
}

/**
 * Who may decide on a record: a reviewer who neither created nor edited it.
 * `involved` = creator plus every member who created or edited any version step.
 */
export function fourEyesProblem(actorMemberId: string, involved: Iterable<string>): string | null {
  for (const id of involved) if (id === actorMemberId) return "You created or edited this record, so another reviewer must validate it.";
  return null;
}

export type FinDecision = "APPROVE" | "REJECT" | "FLAG" | "REOPEN";

/** Status transitions for financing records and requirements (no in-place amendment: use a new version). */
export function nextStatus(status: ValidationStatus, decision: FinDecision, reason: string | null): { ok: true; status: ValidationStatus } | { ok: false; error: string } {
  if (status === "SUPERSEDED") return { ok: false, error: "This version has been replaced by a newer one." };
  const validated = status === "APPROVED" || status === "AMENDED";
  switch (decision) {
    case "APPROVE":
      if (validated) return { ok: false, error: "Already approved." };
      if (status === "REJECTED") return { ok: false, error: "Rejected. Reopen it first." };
      return { ok: true, status: "APPROVED" };
    case "REJECT":
      if (validated) return { ok: false, error: "Approved records aren't rejected. Create a corrected version instead." };
      if (status === "REJECTED") return { ok: false, error: "Already rejected." };
      if (!reason) return { ok: false, error: "Give a reason for rejecting." };
      return { ok: true, status: "REJECTED" };
    case "FLAG":
      if (validated) return { ok: false, error: "Approved records can't be flagged. Create a corrected version instead." };
      if (!reason) return { ok: false, error: "Say what needs validating." };
      return { ok: true, status: "REQUIRES_VALIDATION" };
    case "REOPEN":
      if (validated) return { ok: false, error: "Approved records are changed by creating a new version, not by reopening." };
      if (status === "PENDING_REVIEW") return { ok: false, error: "Already awaiting review." };
      if (!reason) return { ok: false, error: "Give a reason for reopening." };
      return { ok: true, status: "PENDING_REVIEW" };
  }
}

/** Editable fields can change only before approval. */
export function canEditStatus(status: ValidationStatus): boolean {
  return status === "PENDING_REVIEW" || status === "REQUIRES_VALIDATION" || status === "REJECTED";
}

// ── Mapping database rows for the calculation engine ─────────────────────────

export interface FinRow {
  id: string;
  ref: string;
  countryId: string;
  stage: string;
  scope: string;
  sourceId: string;
  originalAmount: { toString(): string };
  originalCurrency: string;
  convertedAmount: { toString(): string } | null;
  convertedCurrency: string | null;
  status: string;
  reportingPeriod: string | null;
  financialYear: { label: string } | null;
  source: { name: string; isDomestic: boolean; sourceType: string };
}

export function periodOf(r: { financialYear: { label: string } | null; reportingPeriod: string | null }): string {
  return r.financialYear?.label ?? r.reportingPeriod ?? "";
}

const dec = (d: { toString(): string } | null) => (d == null ? null : d.toString());

export function toCalcRecord(r: FinRow): CalcRecord {
  return {
    id: r.id,
    ref: r.ref,
    countryId: r.countryId,
    period: periodOf(r),
    stage: r.stage as FinancingStage,
    scope: r.scope,
    sourceId: r.sourceId,
    sourceName: r.source.name,
    isDomestic: r.source.isDomestic,
    // External = donor money. Households and the domestic private sector are neither government nor external.
    isExternal: r.source.sourceType.startsWith("EXTERNAL_"),
    originalAmount: dec(r.originalAmount)!,
    originalCurrency: r.originalCurrency,
    convertedAmount: dec(r.convertedAmount),
    convertedCurrency: r.convertedCurrency,
    status: r.status as ValidationStatus,
  };
}

export function toCalcRequirement(q: {
  id: string;
  countryId: string;
  scope: string;
  amount: { toString(): string };
  currency: string;
  status: string;
  reportingPeriod: string | null;
  financialYear: { label: string } | null;
}): CalcRequirement {
  return { id: q.id, countryId: q.countryId, period: periodOf(q), scope: q.scope, amount: q.amount.toString(), currency: q.currency, status: q.status as ValidationStatus };
}

/** Formats a stored decimal string for display without float conversion: 1234567.5 → "1,234,567.50". */
export function formatMoney(v: string | null | undefined): string {
  if (v == null) return "—";
  const neg = v.startsWith("-");
  const [w, f = ""] = v.replace(/^-/, "").split(".");
  return `${neg ? "−" : ""}${w.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${f.padEnd(2, "0").slice(0, 2)}`;
}

export const SOURCE_TYPES: Record<string, string> = {
  GOVERNMENT_DOMESTIC: "Government (domestic public)",
  EXTERNAL_BILATERAL: "External: bilateral donor",
  EXTERNAL_MULTILATERAL: "External: multilateral",
  EXTERNAL_PRIVATE_FOUNDATION: "External: private foundation",
  EXTERNAL_OTHER: "External: other",
  DOMESTIC_PRIVATE: "Domestic private sector",
  HOUSEHOLD_OUT_OF_POCKET: "Households (out-of-pocket)",
  INSURANCE: "Health insurance",
  OTHER: "Other",
};
