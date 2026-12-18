import { describe, expect, it } from "vitest";
import {
  budgetExecutionRate,
  budgetReleaseRate,
  allocationExpenditureDifference,
  domesticShare,
  externalShare,
  donorConcentration,
  financingGap,
  undisbursedCommitments,
  costPerCyp,
  trend,
  percent,
  toMinor,
  fromMinor,
  displayValue,
  type CalcRecord,
} from "@/lib/fp-hub/calculations";
import { applyReview, aiAllowed, can, canAccessCountry, ReviewError } from "@/lib/fp-hub/permissions";
import { profile } from "@/lib/fp-hub/roadmap";

// Synthetic test fixtures only — not real country data.
let n = 0;
function rec(p: Partial<CalcRecord>): CalcRecord {
  n++;
  return {
    id: `r${n}`,
    countryId: "C1",
    period: "FY1",
    stage: "EXPENDITURE",
    scope: "FP_TOTAL",
    sourceId: "gov",
    isDomestic: true,
    originalAmount: "0",
    originalCurrency: "XXX",
    status: "APPROVED",
    ...p,
  };
}

describe("money helpers", () => {
  it("round-trips decimal strings without float drift", () => {
    expect(fromMinor(toMinor("0.1") + toMinor("0.2"))).toBe("0.30");
    expect(fromMinor(toMinor("-12.5"))).toBe("-12.50");
    expect(() => toMinor("1,000")).toThrow();
  });
  it("rounds percentages half up", () => {
    expect(percent(BigInt(1), BigInt(3))).toBe("33.3");
    expect(percent(BigInt(2), BigInt(3))).toBe("66.7");
    expect(percent(BigInt(1), BigInt(8), 2)).toBe("12.50");
  });
});

describe("budget execution and release (test 7: explicit denominators)", () => {
  const rows = [
    rec({ stage: "APPROVED_ALLOCATION", originalAmount: "1000" }),
    rec({ stage: "REVISED_ALLOCATION", originalAmount: "800" }),
    rec({ stage: "RELEASE", originalAmount: "600" }),
    rec({ stage: "EXPENDITURE", originalAmount: "500" }),
    rec({ stage: "COMMITMENT", originalAmount: "9999" }),
  ];
  it("execution = expenditure / approved allocation", () => {
    const r = budgetExecutionRate(rows);
    expect(r.status).toBe("OK");
    expect(r.value).toBe("50.0");
    expect(r.denominator?.label).toMatch(/Approved allocation/);
    expect(r.denominator?.amount).toBe("1000.00");
    expect(r.numerator?.recordIds).toHaveLength(1);
  });
  it("execution against revised allocation uses the revised figure only", () => {
    expect(budgetExecutionRate(rows, "REVISED_ALLOCATION").value).toBe("62.5");
  });
  it("release = releases / approved allocation", () => {
    expect(budgetReleaseRate(rows).value).toBe("60.0");
  });
  it("difference between allocation and expenditure", () => {
    expect(allocationExpenditureDifference(rows).value).toBe("500.00");
  });
  it("commitments are never counted as allocation or expenditure (test 6)", () => {
    const r = budgetExecutionRate(rows);
    expect(r.numerator?.recordIds).not.toContain(rows[4].id);
    expect(r.denominator?.recordIds).not.toContain(rows[4].id);
  });
});

describe("incomparable data is flagged, not aggregated (test 8)", () => {
  it("different financial years", () => {
    const r = budgetExecutionRate([
      rec({ stage: "APPROVED_ALLOCATION", originalAmount: "100", period: "FY1" }),
      rec({ stage: "EXPENDITURE", originalAmount: "50", period: "FY2" }),
    ]);
    expect(r.status).toBe("NOT_COMPARABLE");
    expect(r.value).toBeNull();
    expect(displayValue(r)).toBe("Not comparable");
  });
  it("different currencies with no conversion", () => {
    const r = domesticShare([
      rec({ originalAmount: "100", originalCurrency: "AAA" }),
      rec({ originalAmount: "100", originalCurrency: "BBB", isDomestic: false, sourceId: "d1" }),
    ]);
    expect(r.status).toBe("NOT_COMPARABLE");
    expect(r.problems.join(" ")).toMatch(/currencies|conversion/);
  });
  it("uses explicit conversions when a target currency is requested", () => {
    const r = domesticShare(
      [
        rec({ originalAmount: "1000", originalCurrency: "AAA", convertedAmount: "10", convertedCurrency: "USD" }),
        rec({ originalAmount: "30", originalCurrency: "USD", isDomestic: false, sourceId: "d1" }),
      ],
      { currency: "USD" },
    );
    expect(r.status).toBe("OK");
    expect(r.value).toBe("25.0");
    expect(r.currency).toBe("USD");
  });
  it("different scopes", () => {
    const r = externalShare([
      rec({ originalAmount: "100", scope: "FP_TOTAL" }),
      rec({ originalAmount: "100", scope: "FP_COMMODITIES", isDomestic: false, sourceId: "d1" }),
    ]);
    expect(r.status).toBe("NOT_COMPARABLE");
  });
  it("missing data is NO_DATA, never zero", () => {
    const r = budgetExecutionRate([rec({ stage: "APPROVED_ALLOCATION", originalAmount: "100" })]);
    expect(r.status).toBe("NO_DATA");
    expect(displayValue(r)).toBe("Data not available");
    const t = trend([rec({ originalAmount: "5", period: "FY1" })], ["FY1", "FY2"], "EXPENDITURE");
    expect(t[1].amount).toBeNull();
    expect(t[1].status).toBe("NO_DATA");
  });
});

describe("validation status gates calculations", () => {
  const rows = [
    rec({ stage: "APPROVED_ALLOCATION", originalAmount: "100" }),
    rec({ stage: "EXPENDITURE", originalAmount: "40", status: "PENDING_REVIEW" }),
  ];
  it("unvalidated records are left out by default", () => {
    const r = budgetExecutionRate(rows);
    expect(r.status).toBe("NO_DATA");
    expect(r.caveats.join(" ")).toMatch(/awaiting validation/);
  });
  it("can be included on request, and the result is flagged", () => {
    const r = budgetExecutionRate(rows, "APPROVED_ALLOCATION", { includeUnvalidated: true });
    expect(r.value).toBe("40.0");
    expect(r.usesUnvalidatedData).toBe(true);
  });
  it("rejected and superseded records are never used", () => {
    const r = budgetExecutionRate(
      [...rows, rec({ stage: "EXPENDITURE", originalAmount: "99", status: "REJECTED" })],
      "APPROVED_ALLOCATION",
      { includeUnvalidated: true },
    );
    expect(r.value).toBe("40.0");
  });
});

describe("composition and sustainability", () => {
  const rows = [
    rec({ originalAmount: "200" }),
    rec({ originalAmount: "600", isDomestic: false, sourceId: "d1" }),
    rec({ originalAmount: "200", isDomestic: false, sourceId: "d2" }),
  ];
  it("domestic and external shares use total comparable expenditure", () => {
    expect(domesticShare(rows).value).toBe("20.0");
    expect(externalShare(rows).value).toBe("80.0");
  });
  it("donor concentration (HHI) over external sources", () => {
    const r = donorConcentration(rows);
    expect(r.value).toBe("6250"); // 75² + 25²
    expect(r.topSourceId).toBe("d1");
  });
});

describe("financing gap", () => {
  const req = [{ id: "q1", countryId: "C1", period: "FY1", scope: "FP_TOTAL", amount: "1000", currency: "XXX", status: "APPROVED" as const }];
  it("gap = requirement − confirmed financing at the named stages", () => {
    const r = financingGap(
      req,
      [rec({ stage: "APPROVED_ALLOCATION", originalAmount: "300" }), rec({ stage: "COMMITMENT", originalAmount: "200", sourceId: "d1", isDomestic: false })],
      ["APPROVED_ALLOCATION", "COMMITMENT"],
    );
    expect(r.status).toBe("OK");
    expect(r.value).toBe("500.00");
    expect(r.formula).toMatch(/APPROVED_ALLOCATION, COMMITMENT/);
  });
  it("refuses to double count one source at two stages", () => {
    const r = financingGap(
      req,
      [rec({ stage: "APPROVED_ALLOCATION", originalAmount: "300" }), rec({ stage: "COMMITMENT", originalAmount: "300" })],
      ["APPROVED_ALLOCATION", "COMMITMENT"],
    );
    expect(r.status).toBe("NOT_COMPARABLE");
    expect(r.problems.join(" ")).toMatch(/double count/);
  });
  it("undisbursed commitments = commitments − matching releases", () => {
    const r = undisbursedCommitments([
      rec({ stage: "COMMITMENT", originalAmount: "500", sourceId: "d1", isDomestic: false }),
      rec({ stage: "RELEASE", originalAmount: "200", sourceId: "d1", isDomestic: false }),
      rec({ stage: "RELEASE", originalAmount: "50", sourceId: "gov" }),
    ]);
    expect(r.value).toBe("300.00");
    expect(r.caveats.join(" ")).toMatch(/no matching commitment/);
  });
});

describe("cost per CYP", () => {
  it("requires same period", () => {
    const rows = [rec({ originalAmount: "1000" })];
    expect(costPerCyp(rows, { id: "o", value: "400", period: "FY1", countryId: "C1", status: "APPROVED" }).value).toBe("2.50");
    expect(costPerCyp(rows, { id: "o", value: "400", period: "FY2", countryId: "C1", status: "APPROVED" }).status).toBe("NOT_COMPARABLE");
    expect(costPerCyp(rows, null).status).toBe("NO_DATA");
  });
});

describe("roles and access (test 14)", () => {
  it("read-only users cannot edit, review or export", () => {
    expect(can("READ_ONLY", "workspace.view")).toBe(true);
    expect(can("READ_ONLY", "data.edit")).toBe(false);
    expect(can("READ_ONLY", "data.review")).toBe(false);
    expect(can("READ_ONLY", "report.export")).toBe(false);
  });
  it("analysts cannot validate; reviewers can; only admins manage countries and members", () => {
    expect(can("ANALYST", "data.review")).toBe(false);
    expect(can("REVIEWER", "data.review")).toBe(true);
    expect(can("REVIEWER", "country.manage")).toBe(false);
    expect(can("ADMIN", "members.manage")).toBe(true);
  });
  it("country scoping", () => {
    const scope = { role: "ANALYST" as const, allCountries: false, countryIds: ["C1"] };
    expect(canAccessCountry(scope, "C1")).toBe(true);
    expect(canAccessCountry(scope, "C2")).toBe(false);
    expect(canAccessCountry(null, "C1")).toBe(false);
  });
  it("AI needs server config, member permission and per-document client authorisation", () => {
    const m = { role: "ANALYST" as const, aiUseAllowed: true };
    expect(aiAllowed(m, { aiProcessingAllowed: false, confidential: true }, true).ok).toBe(false);
    expect(aiAllowed(m, { aiProcessingAllowed: true, confidential: true }, false).ok).toBe(false);
    expect(aiAllowed({ ...m, aiUseAllowed: false }, { aiProcessingAllowed: true, confidential: true }, true).ok).toBe(false);
    expect(aiAllowed(m, { aiProcessingAllowed: true, confidential: true }, true).ok).toBe(true);
  });
});

describe("human review of extracts (tests 4, 5)", () => {
  const ai = { status: "PENDING_REVIEW" as const, originalValue: { amount: "100" }, currentValue: null, createdById: "m1", origin: "AI_EXTRACTED" as const };
  const reviewer = { memberId: "m2", role: "REVIEWER" as const };
  it("approve keeps the AI value and records the event", () => {
    const o = applyReview(ai, "APPROVE", reviewer);
    expect(o.status).toBe("APPROVED");
    expect(o.currentValue).toEqual({ amount: "100" });
    expect(o.event.fromStatus).toBe("PENDING_REVIEW");
  });
  it("amend stores the edited value and keeps the original separately", () => {
    const o = applyReview(ai, "AMEND", reviewer, { editedValue: { amount: "110" }, reason: "Table total, p. 12" });
    expect(o.status).toBe("AMENDED");
    expect(o.event.before).toEqual({ amount: "100" });
    expect(o.event.after).toEqual({ amount: "110" });
    expect(ai.originalValue).toEqual({ amount: "100" });
  });
  it("analysts cannot approve; approved data can't be re-approved or silently changed", () => {
    expect(() => applyReview(ai, "APPROVE", { memberId: "m3", role: "ANALYST" })).toThrow(ReviewError);
    const approved = { ...ai, status: "APPROVED" as const, currentValue: { amount: "100" } };
    expect(() => applyReview(approved, "AMEND", reviewer, { editedValue: { amount: "1" }, reason: "x" })).toThrow(/Reopen/);
    expect(() => applyReview(approved, "REOPEN", reviewer)).toThrow(/reason/);
  });
  it("four-eyes: no self-approval of manual entries", () => {
    const manual = { ...ai, origin: "MANUAL" as const, createdById: "m2" };
    expect(() => applyReview(manual, "APPROVE", reviewer)).toThrow(/another reviewer/);
  });
  it("reject needs a reason", () => {
    expect(() => applyReview(ai, "REJECT", reviewer)).toThrow();
    expect(applyReview(ai, "REJECT", reviewer, { reason: "Wrong year" }).status).toBe("REJECTED");
  });
});

describe("roadmap maturity (test 9)", () => {
  it("not evidenced is excluded from the mean and reported", () => {
    const p = profile([
      { code: "D1", rating: "ESTABLISHED" },
      { code: "D2", rating: "ABSENT" },
      { code: "D3", rating: "NOT_EVIDENCED" },
      { code: "D4", rating: null },
    ]);
    expect(p.mean).toBe("1.50");
    expect(p.notEvidenced).toBe(1);
    expect(p.notAssessed).toBe(1);
  });
  it("weighting only with a documented rationale", () => {
    const scores = [{ code: "D1", rating: "STRONG_ADAPTIVE" as const }, { code: "D2", rating: "ABSENT" as const }];
    expect(() => profile(scores, { enabled: true, weights: { D1: 3 } })).toThrow();
    expect(profile(scores, { enabled: true, rationale: "Client priority on D1", weights: { D1: 3 } }).mean).toBe("3.00");
    expect(profile(scores).mean).toBe("2.00");
  });
});

describe("household and private domestic money", () => {
  it("counts as neither government-domestic nor external", () => {
    const rows = [
      rec({ originalAmount: "200" }), // government
      rec({ originalAmount: "500", isDomestic: false, isExternal: true, sourceId: "d1" }),
      rec({ originalAmount: "300", isDomestic: false, isExternal: false, sourceId: "hh" }), // households
    ];
    expect(domesticShare(rows).value).toBe("20.0");
    expect(externalShare(rows).value).toBe("50.0");
    expect(donorConcentration(rows).value).toBe("10000"); // one external donor
  });
});
