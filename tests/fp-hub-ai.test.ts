import { describe, expect, it } from "vitest";
import { batchLabel, checkItems, norm, numbersIn, planBatches, type AiItem } from "@/lib/fp-hub/ai-check";
import type { Segment } from "@/lib/fp-hub/extract";
import { readValue } from "@/lib/fp-hub/extract-value";

const seg = (locator: string, text: string, locatorType: Segment["locatorType"] = "PAGE"): Segment => ({ locatorType, locator, text });

const PAGE = seg(
  "p. 7",
  `Table 3: Health budget (MK billion)
The approved allocation for family planning commodities in FY2023/24 was MK 2.5 billion, of which 1,234,567 was released.
Donors committed US$ 4.2 million.`,
);

const base = (over: Partial<AiItem>): AiItem => ({
  segment: "p. 7",
  detail: null,
  quote: "The approved allocation for family planning commodities in FY2023/24 was MK 2.5 billion",
  kind: "BUDGET_ALLOCATION",
  statement_type: "REPORTED_FACT",
  theme: "Budget allocation and execution",
  summary: "FP commodities allocation FY2023/24.",
  amount_as_printed: "2.5",
  scale: "billions",
  currency: "MWK",
  stage: "APPROVED_ALLOCATION",
  scope: "FP_COMMODITIES",
  period: "FY2023/24",
  funding_source: null,
  agent: null,
  indicator_value: null,
  unit: null,
  population: null,
  confidence: "high",
  ...over,
});

describe("AI suggestions are checked against the text", () => {
  it("keeps a fully supported figure and converts it exactly", () => {
    const { kept, dropped } = checkItems([base({})], [PAGE]);
    expect(dropped).toEqual([]);
    expect(kept).toHaveLength(1);
    expect(kept[0].value).toMatchObject({ amount: "2500000000", amountAsReported: "2.5", scale: "billions", currency: "MWK", stage: "APPROVED_ALLOCATION" });
    expect(kept[0].notes).toEqual([]);
    expect(kept[0].confidence).toBe("HIGH");
  });

  it("drops an item whose quote is not in the text", () => {
    const r = checkItems([base({ quote: "The allocation was MK 3.1 billion" })], [PAGE]);
    expect(r.kept).toEqual([]);
    expect(r.dropped[0].reason).toMatch(/not found/);
  });

  it("drops an item that points at a part that wasn't sent", () => {
    const r = checkItems([base({ segment: "p. 99" })], [PAGE]);
    expect(r.kept).toEqual([]);
    expect(r.dropped[0].reason).toMatch(/not a part/);
  });

  it("clears an amount that is not in the quote (never invented)", () => {
    const { kept } = checkItems([base({ amount_as_printed: "3.0" })], [PAGE]);
    expect(kept[0].value.amount).toBeNull();
    expect(kept[0].notes.join(" ")).toMatch(/not in the quote/);
  });

  it("clears a currency the text doesn't state", () => {
    const { kept } = checkItems([base({ currency: "EUR" })], [PAGE]);
    expect(kept[0].value.currency).toBeNull();
    expect(kept[0].value.amount).toBe("2500000000");
  });

  it("clears a scale the text doesn't state", () => {
    const p = seg("p. 2", "Released: 1,234,567 for FP.");
    const { kept } = checkItems([base({ segment: "p. 2", quote: "Released: 1,234,567 for FP", amount_as_printed: "1,234,567", scale: "millions", currency: null })], [p]);
    expect(kept[0].value.amount).toBeNull();
    expect(kept[0].notes.join(" ")).toMatch(/no scale/);
  });

  it("keeps amounts printed with thousands separators", () => {
    const { kept } = checkItems([base({ quote: "of which 1,234,567 was released", amount_as_printed: "1,234,567", scale: "units", kind: "BUDGET_RELEASE", stage: "RELEASE" })], [PAGE]);
    expect(kept[0].value.amount).toBe("1234567");
  });

  it("recognises common currency marks (US$ for USD)", () => {
    const { kept } = checkItems([base({ quote: "Donors committed US$ 4.2 million", amount_as_printed: "4.2", scale: "millions", currency: "USD", kind: "COMMITMENT" })], [PAGE]);
    expect(kept[0].value).toMatchObject({ amount: "4200000", currency: "USD" });
  });

  it("ignores spacing and typographic quote differences", () => {
    const p = seg("p. 3", "The Ministry said: “FP is a priority”.\nIt  will   increase funding.");
    const { kept } = checkItems([base({ segment: "p. 3", quote: 'said: "FP is a priority". It will increase funding', kind: "POLICY_COMMITMENT", amount_as_printed: null, currency: null })], [p]);
    expect(kept).toHaveLength(1);
  });

  it("rejects a row reference that doesn't exist, keeps one that does", () => {
    const sheet = seg("Sheet 'Budget'", "Row 5: FP commodities | 2500\nRow 6: Total | 9000", "SHEET_CELL");
    const it1 = base({ segment: "Sheet 'Budget'", detail: "row 118", quote: "Row 5: FP commodities | 2500", amount_as_printed: "2500", scale: "units", currency: null });
    const it2 = { ...it1, detail: "row 5", quote: "Row 6: Total | 9000", amount_as_printed: "9000" };
    const { kept } = checkItems([it1, it2], [sheet]);
    expect(kept[0].locator).toBe("Sheet 'Budget'");
    expect(kept[0].notes.join(" ")).toMatch(/row 118/);
    expect(kept[1].locator).toBe("Sheet 'Budget', row 5");
  });

  it("removes duplicates within a run and unknown values", () => {
    const { kept } = checkItems([base({ stage: "MADE_UP", theme: "Invented" }), base({})], [PAGE]);
    expect(kept).toHaveLength(1);
    expect(kept[0].value.stage).toBeNull();
    expect(kept[0].thematicCategory).toBeNull();
  });

  it("checks indicator values against the quote", () => {
    const p = seg("p. 4", "Modern contraceptive prevalence was 47.2% among married women.");
    const ok = checkItems([base({ segment: "p. 4", kind: "INDICATOR_VALUE", quote: "Modern contraceptive prevalence was 47.2%", indicator_value: "47.2%", amount_as_printed: null, currency: null })], [p]);
    expect(ok.kept[0].value.value).toBe("47.2%");
    const bad = checkItems([base({ segment: "p. 4", kind: "INDICATOR_VALUE", quote: "Modern contraceptive prevalence was 47.2%", indicator_value: "52", amount_as_printed: null, currency: null })], [p]);
    expect(bad.kept[0].value.value).toBeNull();
  });

  it("finds a quote across the pieces of a long split page", () => {
    const pieces = [seg("p. 9", "first half of the page"), seg("p. 9", "second half with the quote we need")];
    const { kept } = checkItems([base({ segment: "p. 9", quote: "with the quote we need", kind: "CONTEXT", amount_as_printed: null, currency: null })], pieces);
    expect(kept).toHaveLength(1);
  });
});

describe("helpers", () => {
  it("norm and numbersIn", () => {
    expect(norm("  A “B”  –  c ")).toBe('a "b" - c');
    expect(numbersIn("MK 1,234,567 and 2.50 in 2023")).toEqual(["1234567", "2.5", "2023"]);
  });

  it("plans batches without splitting parts, splitting only oversize ones", () => {
    const segs = [seg("p. 1", "a".repeat(8000)), seg("p. 2", "b".repeat(8000)), seg("p. 3", "c".repeat(8000)), seg("p. 4", ""), seg("p. 5", `${"x".repeat(15000)}\n${"y".repeat(15000)}`)];
    const b = planBatches(segs, 20000);
    expect(b.map(batchLabel)).toEqual(["p. 1 – p. 2", "p. 3", "p. 5", "p. 5"]);
  });
});

describe("amendment values", () => {
  const fd = (o: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(o)) f.set(k, v);
    return f;
  };
  it("builds a figure value and keeps missing fields null", () => {
    const r = readValue(fd({ amount: "2.5", scale: "millions" }), "EXPENDITURE", "Spent");
    expect(r).toEqual({ value: { amount: "2500000", amountAsReported: "2.5", scale: "millions", currency: null, stage: null, scope: null, period: null, source: null, agent: null, text: "Spent" } });
  });
  it("refuses ambiguous amounts and bad currencies", () => {
    expect(readValue(fd({ amount: "1.234.5" }), "EXPENDITURE", "x")).toHaveProperty("error");
    expect(readValue(fd({ amount: "1", currency: "kwacha" }), "EXPENDITURE", "x")).toHaveProperty("error");
  });
});
