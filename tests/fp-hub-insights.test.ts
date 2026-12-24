import { describe, expect, it } from "vitest";
import { checkInsights, insightDocRefs, numbersIn, unsupportedNumbers, type RawInsight } from "@/lib/fp-hub/insights";
import { can } from "@/lib/fp-hub/permissions";

const passages = [
  { docRef: "DOC-00001", locator: "p. 1", text: "Funding for family planning commodities rose from MK700 million in 2024/25 to MK770 million in 2025/26." },
  { docRef: "DOC-00002", locator: "p. 3", text: "Over K6 billion is estimated to be required annually." },
];
const src = (quote: string, ref = "DOC-00001", locator = "p. 1") => ({ ref, locator, quote });
const raw = (o: Partial<RawInsight> = {}): RawInsight => ({
  kind: "FINDING",
  theme: "COMMODITIES",
  headline: "The commodities budget rose to MK770 million in 2025/26",
  body: "It was MK700 million the year before.",
  implication: "It remains small.",
  replaces: null,
  sources: [src("from MK700 million in 2024/25 to MK770 million in 2025/26")],
  chart: null,
  ...o,
});

describe("insight checks", () => {
  it("keeps a supported finding without warnings", () => {
    const { insights, dropped } = checkInsights([raw()], passages, []);
    expect(dropped).toBe(0);
    expect(insights[0].warnings).toEqual([]);
  });
  it("discards a finding whose quotes are not in the evidence", () => {
    expect(checkInsights([raw({ sources: [src("MK999 million was released")] })], passages, [])).toEqual({ insights: [], dropped: 1 });
  });
  it("removes unconfirmed quotes and says so", () => {
    const { insights } = checkInsights([raw({ sources: [...raw().sources, src("made up words here")] })], passages, []);
    expect(insights[0].sources).toHaveLength(1);
    expect(insights[0].warnings[0]).toContain("1 cited quote was not found");
  });
  it("warns about calculated or invented numbers", () => {
    const { insights } = checkInsights([raw({ body: "That is a 10.5% rise, leaving 88% unfunded." })], passages, []);
    expect(insights[0].warnings.join()).toContain("10.5, 88");
  });
  it("allows gaps without sources", () => {
    expect(checkInsights([raw({ kind: "GAP", headline: "No release data", body: "The evidence has no releases.", sources: [] })], passages, []).insights).toHaveLength(1);
  });
  it("only links to insights that are really published", () => {
    const { insights } = checkInsights([raw({ replaces: "INS-00001" }), raw({ replaces: "INS-00009" })], passages, ["INS-00001"]);
    expect(insights.map((i) => i.replacesRef)).toEqual(["INS-00001", null]);
  });
});

describe("insight charts", () => {
  const point = (label: string, value: string, quote: string) => ({ label, value, source: src(quote) });
  it("keeps a chart whose every value is in its own quote", () => {
    const { insights } = checkInsights([raw({ chart: { title: "t", unit: "MK million", points: [point("2024/25", "700", "MK700 million in 2024/25"), point("2025/26", "770", "MK770 million in 2025/26")] } })], passages, []);
    expect(insights[0].chart?.points.map((p) => p.value)).toEqual([700, 770]);
  });
  it("drops the whole chart when one value is not", () => {
    const { insights } = checkInsights([raw({ chart: { title: "t", unit: "MK million", points: [point("a", "700", "MK700 million in 2024/25"), point("b", "780", "MK770 million in 2025/26")] } })], passages, []);
    expect(insights[0].chart).toBeNull();
    expect(insights[0].warnings.join()).toContain("chart was removed");
  });
});

describe("helpers and permission", () => {
  it("reads numbers and ignores years and small counts", () => {
    expect(numbersIn("MK1,200.50 and 7")).toEqual(["1200.5", "7"]);
    expect(unsupportedNumbers("In 2025 and 2024/25, FP2030: 3 donors gave 45", [])).toEqual(["45"]);
  });
  it("lists every document relied on", () => {
    expect(insightDocRefs({ sources: [src("a")], chart: { points: [{ ref: "DOC-00002" }, { ref: "DOC-00001" }] } })).toEqual(["DOC-00001", "DOC-00002"]);
  });
  it("lets only administrators vet evidence", () => {
    expect(["ADMIN", "REVIEWER", "ANALYST", "READ_ONLY"].map((r) => can(r as never, "evidence.vet"))).toEqual([true, false, false, false]);
  });
});
