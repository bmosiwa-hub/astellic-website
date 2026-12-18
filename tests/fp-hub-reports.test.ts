import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { toDocx, toPdf, type ExportInput } from "../lib/fp-hub/report-export";
import { blocks, citedRefs, fileStem, mergeRefreshed, numberCitations, reportFlags, reportMove, uncitedFigures, type Citation, type ReportSection } from "../lib/fp-hub/report-model";

const sec = (key: string, body: string, extra: Partial<ReportSection> = {}): ReportSection => ({ key, heading: key, body, notes: [], tables: [], ...extra });
const cit = (ref: string, n: number, validated = true): Citation => ({ n, ref, kind: ref.slice(0, ref.indexOf("-")) as Citation["kind"], label: "x", document: "DOC-00001 · Test", locator: "p. 1", status: validated ? "approved" : "pending review", validated, confidential: false });

describe("citations", () => {
  it("numbers references in order of first appearance across text, notes and tables", () => {
    const s = [
      sec("a", "Spending rose [FIN-00002] and [E:EV-00001].", { notes: ["Note [DOC-00003]"] }),
      sec("b", "Again [FIN-00002].", { tables: [{ caption: "", head: ["x"], rows: [["[REQ-00004]"]] }] }),
    ];
    expect(citedRefs(s)).toEqual(["FIN-00002", "EV-00001", "DOC-00003", "REQ-00004"]);
  });
  it("replaces tokens with numbers and merges adjacent ones", () => {
    const n = new Map([["FIN-00002", 1], ["EV-00001", 2]]);
    expect(numberCitations("A [FIN-00002] [EV-00001]; B [F:FIN-00002].", n)).toBe("A [1, 2]; B [1].");
    expect(numberCitations("Unknown [EV-09999] stays.", n)).toBe("Unknown [EV-09999] stays.");
  });
});

describe("text structure", () => {
  it("splits paragraphs and bullets", () => {
    expect(blocks("One\nline two\n\n- a\n- b\nAfter")).toEqual([
      { kind: "p", text: "One line two" },
      { kind: "ul", items: ["a", "b"] },
      { kind: "p", text: "After" },
    ]);
  });
  it("warns about figures without a citation but not years or cited figures", () => {
    expect(uncitedFigures("Spending fell to 61.5% in 2023.")).toHaveLength(1);
    expect(uncitedFigures("MWK 1,250,000 was released.")).toHaveLength(1);
    expect(uncitedFigures("Spending fell to 61.5% [FIN-00001].")).toHaveLength(0);
    expect(uncitedFigures("The 2021 roadmap covers 2021 to 2025.")).toHaveLength(0);
    // Checked per sentence: a citation elsewhere in the paragraph doesn't cover it.
    expect(uncitedFigures("Domestic sources led [FIN-00002]. Spending reached 75% of the total.")).toEqual(["Spending reached 75% of the total."]);
  });
});

describe("flags", () => {
  it("blocks empty sections, unknown and unvalidated citations", () => {
    const s = [sec("a", ""), sec("b", "Rate [FIN-00001] [EV-00002] [EV-00009]")];
    const f = reportFlags(s, new Map<string, Citation | null>([["FIN-00001", cit("FIN-00001", 1)], ["EV-00002", cit("EV-00002", 2, false)], ["EV-00009", null]]));
    expect(f.filter((x) => x.level === "block").map((x) => x.text).join(" | ")).toMatch(/no text[\s\S]*EV-00002 is not validated[\s\S]*EV-00009 doesn.t exist/);
  });
  it("a section with data but no analysis only warns", () => {
    const f = reportFlags([sec("a", "", { tables: [{ caption: "", head: ["x"], rows: [] }] })], new Map());
    expect(f).toEqual([{ section: "a", level: "warn", text: expect.stringMatching(/No analysis/) }]);
  });
});

describe("workflow", () => {
  const ok = { reason: null, blockingFlags: 0, involved: false };
  it("can't be submitted or finalised with blocking flags", () => {
    expect(reportMove("DRAFT", "SUBMIT", { ...ok, blockingFlags: 2 }).ok).toBe(false);
    expect(reportMove("IN_REVIEW", "FINALISE", { ...ok, blockingFlags: 1 }).ok).toBe(false);
  });
  it("needs a second person to finalise and a reason to return or reopen", () => {
    expect(reportMove("IN_REVIEW", "FINALISE", { ...ok, involved: true }).ok).toBe(false);
    expect(reportMove("IN_REVIEW", "FINALISE", ok)).toEqual({ ok: true, status: "FINAL" });
    expect(reportMove("IN_REVIEW", "RETURN", ok).ok).toBe(false);
    expect(reportMove("FINAL", "REOPEN", { ...ok, reason: "new data" })).toEqual({ ok: true, status: "DRAFT" });
    expect(reportMove("DRAFT", "FINALISE", ok).ok).toBe(false);
  });
  it("refreshing data keeps the analyst's text", () => {
    const merged = mergeRefreshed([sec("a", "mine", { notes: ["old"] })], [sec("a", "generated", { notes: ["new"] }), sec("b", "")]);
    expect(merged.map((s) => [s.body, s.notes[0]])).toEqual([["mine", "new"], ["", undefined]]);
  });
  it("makes safe file names", () => {
    expect(fileStem("Malawi: family planning financing snapshot", 2)).toBe("Malawi-family-planning-financing-snapshot-v2");
  });
});

describe("exports", () => {
  const input: ExportInput = {
    title: "TEST country: family planning financing snapshot",
    typeLabel: "Country financing snapshot",
    countries: "TEST country",
    version: 1,
    status: "DRAFT",
    date: new Date("2026-12-18T00:00:00Z"),
    sections: [
      sec("summary", "Domestic financing covered 75.0% of expenditure [FIN-00001].\n\n- Point → one ≥ two\n- Ǻccent and 中文 fall back safely"),
      sec("landscape", "", { notes: ["2 records awaiting validation are excluded."], tables: [{ caption: "Records", head: ["Ref", "Amount"], rows: Array.from({ length: 80 }, (_, i) => [`[FIN-00001]`, `MWK ${i},000.00 ${"long text ".repeat(i % 5)}`]) }] }),
    ],
    citations: [cit("FIN-00001", 1)],
    flags: [{ section: "landscape", level: "warn", text: "No analysis written; the section shows data only." }],
  };
  it("builds a Word document", async () => {
    const b = await toDocx(input);
    expect(b.subarray(0, 2).toString()).toBe("PK");
    expect(b.length).toBeGreaterThan(5000);
  });
  it("builds a PDF that breaks long tables across pages and survives unsupported characters", async () => {
    const bytes = await toPdf(input);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(4);
    expect(doc.getTitle()).toBe(input.title);
  });
});
