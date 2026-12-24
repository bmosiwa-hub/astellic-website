import { describe, expect, it } from "vitest";
import { readValue } from "@/lib/fp-hub/extract-value";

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
