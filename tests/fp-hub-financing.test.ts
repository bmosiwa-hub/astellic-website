import { describe, expect, it } from "vitest";
import { budgetExecutionRate, displayValue, domesticShare, externalShare } from "../lib/fp-hub/calculations";
import { canEditStatus, convertAmount, formatMoney, fourEyesProblem, nextStatus, parseMoney, parseRate, toCalcRecord, type FinRow } from "../lib/fp-hub/financing";
import { splitNotes } from "../lib/fp-hub/financing-form-data";

describe("parseMoney", () => {
  it("reads amounts exactly, padding to 2 decimals", () => {
    expect(parseMoney("1,250,500,000")).toEqual({ ok: true, value: "1250500000.00" });
    expect(parseMoney("980.5")).toEqual({ ok: true, value: "980.50" });
    expect(parseMoney("0")).toEqual({ ok: true, value: "0.00" });
  });
  it("refuses anything that would need rounding or guessing", () => {
    expect(parseMoney("12.345").ok).toBe(false);
    expect(parseMoney("about 3m").ok).toBe(false);
    expect(parseMoney("").ok).toBe(false);
  });
});

describe("conversion", () => {
  it("is exact and rounds half-up to 2 decimals", () => {
    expect(convertAmount("1000000.00", "0.00057")).toBe("570.00");
    expect(convertAmount("1.00", "0.005")).toBe("0.01"); // 0.005 → 0.01 half-up
    expect(convertAmount("1.00", "0.00499999")).toBe("0.00");
    expect(convertAmount("123456789012.34", "1734.12345678")).toBe("214089313725038.16");
  });
  it("needs a positive rate", () => {
    expect(parseRate("0")).toBeNull();
    expect(parseRate("-1")).toBeNull();
    expect(parseRate("1,734.5")).toBe("1734.5");
    expect(parseRate("0.123456789")).toBeNull(); // more than 8 decimals
  });
});

describe("review rules", () => {
  it("four-eyes: creators and editors can't approve", () => {
    expect(fourEyesProblem("m1", new Set(["m1", "m2"]))).toMatch(/another reviewer/);
    expect(fourEyesProblem("m3", new Set(["m1", "m2"]))).toBeNull();
  });
  it("approved records are changed only by a new version", () => {
    for (const d of ["APPROVE", "REJECT", "FLAG", "REOPEN"] as const) expect(nextStatus("APPROVED", d, "why").ok).toBe(false);
    expect(canEditStatus("APPROVED")).toBe(false);
    expect(canEditStatus("SUPERSEDED")).toBe(false);
    expect(canEditStatus("REJECTED")).toBe(true);
  });
  it("rejecting, flagging and reopening need a reason", () => {
    expect(nextStatus("PENDING_REVIEW", "REJECT", null).ok).toBe(false);
    expect(nextStatus("PENDING_REVIEW", "FLAG", null).ok).toBe(false);
    expect(nextStatus("REJECTED", "REOPEN", null).ok).toBe(false);
    expect(nextStatus("REJECTED", "APPROVE", null).ok).toBe(false);
    expect(nextStatus("REQUIRES_VALIDATION", "APPROVE", null)).toEqual({ ok: true, status: "APPROVED" });
  });
});

const row = (over: Partial<FinRow> & { amount: string; sourceType: string; stage: string; isDomestic?: boolean }): FinRow => ({
  id: over.id ?? Math.random().toString(36).slice(2),
  ref: over.ref ?? "FIN-X",
  countryId: "c1",
  stage: over.stage,
  scope: "FP_COMMODITIES",
  sourceId: over.sourceId ?? over.sourceType,
  originalAmount: over.amount,
  originalCurrency: over.originalCurrency ?? "MWK",
  convertedAmount: null,
  convertedCurrency: null,
  status: over.status ?? "APPROVED",
  reportingPeriod: null,
  financialYear: { label: "2024/25" },
  source: { name: over.sourceType, isDomestic: over.isDomestic ?? over.sourceType === "GOVERNMENT_DOMESTIC", sourceType: over.sourceType },
});

describe("database rows in the calculation engine", () => {
  it("households are neither government nor external", () => {
    const rows = [
      row({ amount: "600", sourceType: "GOVERNMENT_DOMESTIC", stage: "EXPENDITURE" }),
      row({ amount: "300", sourceType: "EXTERNAL_MULTILATERAL", stage: "EXPENDITURE" }),
      row({ amount: "100", sourceType: "HOUSEHOLD_OUT_OF_POCKET", stage: "EXPENDITURE" }),
    ].map(toCalcRecord);
    expect(domesticShare(rows).value).toBe("60.0");
    expect(externalShare(rows).value).toBe("30.0");
  });
  it("pending records are left out and the result says so", () => {
    const rows = [
      row({ amount: "1000", sourceType: "GOVERNMENT_DOMESTIC", stage: "APPROVED_ALLOCATION" }),
      row({ amount: "500", sourceType: "GOVERNMENT_DOMESTIC", stage: "EXPENDITURE" }),
      row({ amount: "400", sourceType: "GOVERNMENT_DOMESTIC", stage: "EXPENDITURE", status: "PENDING_REVIEW" }),
    ].map(toCalcRecord);
    const r = budgetExecutionRate(rows);
    expect(r.value).toBe("50.0");
    expect(r.caveats.join(" ")).toMatch(/1 record\(s\) awaiting validation/);
  });
  it("mixed currencies give no number", () => {
    const rows = [
      row({ amount: "1000", sourceType: "GOVERNMENT_DOMESTIC", stage: "APPROVED_ALLOCATION" }),
      row({ amount: "5", sourceType: "GOVERNMENT_DOMESTIC", stage: "EXPENDITURE", originalCurrency: "USD" }),
    ].map(toCalcRecord);
    const r = budgetExecutionRate(rows);
    expect(r.status).toBe("NOT_COMPARABLE");
    expect(displayValue(r)).toBe("Not comparable");
  });
});

describe("display", () => {
  it("formats stored decimals without float drift", () => {
    expect(formatMoney("12345678901234567.89")).toBe("12,345,678,901,234,567.89");
    expect(formatMoney("-1500")).toBe("−1,500.00");
    expect(formatMoney(null)).toBe("—");
  });
  it("splits the stored basis from notes for editing", () => {
    expect(splitNotes("Basis: Table 4, row 12\nChecked twice")).toEqual({ basis: "Table 4, row 12", notes: "Checked twice" });
    expect(splitNotes("Just a note")).toEqual({ notes: "Just a note" });
    expect(splitNotes(null)).toEqual({});
  });
});
