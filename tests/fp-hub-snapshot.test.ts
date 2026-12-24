import { describe, expect, it } from "vitest";
import { parseImport } from "@/lib/fp-hub/import-format";
import { checkSnapshot, numberWarnings, snapshotDocRefs, snapshotPlace, type RawSnapshot } from "@/lib/fp-hub/snapshot";

const passages = [
  { docRef: "DOC-00001", locator: "p. 1", text: "Malawi allocated MK640 million in 2024/25 and MK854 million in 2025/26 for commodities." },
  { docRef: "DOC-00002", locator: "p. 3", text: "The gap for Malawi rose from US$9.6 million to US$11.4 million." },
  { docRef: "DOC-00003", locator: "p. 2", text: "Zambia released ZMW 20 million in 2025." },
];
const src = (quote: string, ref = "DOC-00001", locator = "p. 1") => ({ ref, locator, quote });
const gap = src("rose from US$9.6 million to US$11.4 million", "DOC-00002", "p. 3");
const zam = src("ZMW 20 million in 2025", "DOC-00003", "p. 2");
const raw = (o: Partial<RawSnapshot> = {}): RawSnapshot => ({
  title: "Money for contraceptives is growing but the gap is too",
  bottomLine: "The allocation reached MK854 million while the gap reached US$11.4 million.",
  figures: [{ label: "Funding gap", value: "US$11.4 million", period: "2025", source: gap }],
  sections: [
    { topic: "DOMESTIC", headline: "The budget line grew", text: "From MK640 million to MK854 million.", sources: [src("MK640 million in 2024/25 and MK854 million in 2025/26")], chart: null },
    { topic: "NEED", headline: "The gap widened", text: "It reached US$11.4 million.", sources: [gap], chart: null },
  ],
  comparison: null,
  considerations: [{ text: "Protect the budget line.", sources: [src("MK854 million in 2025/26")] }],
  gaps: ["How much was spent."],
  ...o,
});
const country = new Map<string, string | null>([["DOC-00001", "Malawi"], ["DOC-00002", null], ["DOC-00003", "Zambia"]]);
const check = (o?: Partial<RawSnapshot>, cs = ["Malawi"]) => checkSnapshot(raw(o), passages, cs, country);

describe("snapshot checks", () => {
  it("keeps supported parts and puts topics in reading order", () => {
    const r = check()!;
    expect(r.content.sections.map((s) => s.topic)).toEqual(["NEED", "DOMESTIC"]);
    expect(r.warnings).toEqual(["Draws on only 2 documents."]);
    expect(snapshotDocRefs(r.content)).toEqual(["DOC-00002", "DOC-00001"]);
  });
  it("removes figures whose value isn't in their quote, and says so", () => {
    const r = check({ figures: [{ label: "Gap", value: "US$12 million", period: "2025", source: gap }, { label: "Gap", value: "large", period: "2025", source: gap }] })!;
    expect(r.content.figures).toEqual([]);
    expect(r.warnings[0]).toMatch(/2 key figures/);
  });
  it("removes sections and points with invented quotes", () => {
    const fake = src("MK999 million was released");
    const r = check({ sections: [...raw().sections, { topic: "DONORS", headline: "h", text: "t", sources: [fake], chart: null }], considerations: [{ text: "x", sources: [fake] }] })!;
    expect(r.content.sections).toHaveLength(2);
    expect(r.content.considerations).toEqual([]);
    expect(check({ sections: [{ topic: "DONORS", headline: "h", text: "t", sources: [fake], chart: null }] })).toBeNull();
  });
  it("flags numbers no quote contains, including after an edit", () => {
    expect(check({ bottomLine: "The gap is 73 percent." })!.warnings.join()).toMatch(/title and main message\): 73/);
    const r = check()!;
    expect(numberWarnings(r.title, { ...r.content, gaps: ["Why 88 clinics closed."] }).join()).toMatch(/88/);
  });
  it("doesn't mistake financial years for amounts", () => {
    expect(check({ bottomLine: "Allocations rose in FY2025/26, FY 23/24 and 2024/25." })!.warnings.join()).not.toMatch(/Number/);
  });
  it("drops a chart when any value is unconfirmed", () => {
    const pts = (v: string) => [{ label: "2024/25", value: "640", source: src("MK640 million in 2024/25") }, { label: "2025/26", value: v, source: src("MK854 million in 2025/26") }];
    const s = (v: string) => check({ sections: [{ ...raw().sections[0], chart: { title: "Budget", unit: "MK million", points: pts(v) } }] })!.content.sections[0].chart;
    expect(s("854")?.points).toHaveLength(2);
    expect(s("900")).toBeNull();
  });
  it("blanks unconfirmed table cells and names countries without evidence", () => {
    const row = (c: string, value: string, source: ReturnType<typeof src>) => ({ country: c, cells: [{ value, period: "2025", source }] });
    const comparison = { title: "Funding", note: "Different currencies", columns: ["Allocated or released"], rows: [row("Malawi", "MK854 million", src("MK854 million in 2025/26")), row("Zambia", "ZMW 20 million", zam), row("Kenya", "KES 5 million", zam)] };
    const r = check({ comparison }, ["Malawi", "Zambia", "Kenya"])!;
    expect(r.content.comparison!.rows.map((x) => x.cells[0]?.value ?? null)).toEqual(["MK854 million", "ZMW 20 million", null]);
    expect(r.warnings.join()).toMatch(/No evidence is cited for: Kenya\./);
  });
});

describe("snapshot places", () => {
  const hub = ["Malawi", "Zambia", "Kenya"];
  const place = (l: string, a: string | null, c: string[]) => snapshotPlace(l, a, c, hub);
  it("covers every level", () => {
    expect(place("COUNTRY", null, ["malawi"])).toEqual({ level: "COUNTRY", area: "Malawi", countries: ["Malawi"] });
    expect(place("MULTI_COUNTRY", "ignored", ["Kenya", "Malawi", "Zambia"])).toMatchObject({ area: "Malawi, Zambia and Kenya" });
    expect(place("REGION", " Southern  Africa ", ["Malawi", "Zambia"])).toMatchObject({ area: "Southern Africa" });
    expect(place("CONTINENT", "Africa", [])).toMatchObject({ area: "Africa", countries: [] });
    expect(place("GLOBAL", null, [])).toEqual({ level: "GLOBAL", area: "Global", countries: hub });
  });
  it("refuses incomplete or unknown places", () => {
    for (const [l, a, c] of [["COUNTRY", null, []], ["COUNTRY", null, ["Malawi", "Kenya"]], ["MULTI_COUNTRY", null, ["Malawi"]], ["REGION", " ", ["Malawi"]], ["PLANET", "x", []], ["COUNTRY", null, ["Atlantis"]]] as const) expect(place(l, a, [...c])).toHaveProperty("error");
  });
});

describe("snapshot files", () => {
  const file = { fpHub: "snapshot", level: "COUNTRY", area: "Malawi", countries: ["Malawi"], preparedAt: "2026-12-24T10:00:00.000Z", snapshot: raw() };
  it("reads a snapshot and ignores attempts to publish it", () => {
    const f = parseImport(JSON.stringify({ ...file, status: "PUBLISHED" }));
    expect(f).toMatchObject({ fpHub: "snapshot", level: "COUNTRY" });
    expect(f).not.toHaveProperty("status");
  });
  it("refuses unknown levels and topics", () => {
    expect(() => parseImport(JSON.stringify({ ...file, level: "PLANET" }))).toThrow(/level/);
    expect(() => parseImport(JSON.stringify({ ...file, snapshot: raw({ sections: [{ ...raw().sections[0], topic: "SPORT" }] }) }))).toThrow(/topic/);
  });
});
