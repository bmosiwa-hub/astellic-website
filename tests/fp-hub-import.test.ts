import { describe, expect, it } from "vitest";
import { MAX_SOURCES, matchScope, parseImport } from "@/lib/fp-hub/import-format";

const source = { url: "https://example.org/a.pdf", title: "Budget", country: "Malawi", docType: "BUDGET_DOCUMENT" };
const evidence = (o: object = {}, extra: object = {}) => JSON.stringify({ fpHub: "evidence", sources: [{ ...source, ...o }], ...extra });
const insight = { kind: "GAP", theme: "BUDGET", headline: "h", body: "b", implication: "", replaces: null, sources: [], chart: null };

describe("import files", () => {
  it("reads an evidence list, with or without a byte-order mark", () => {
    expect(parseImport("\uFEFF" + evidence())).toMatchObject({ fpHub: "evidence", sources: [source] });
  });
  it("ignores attempts to mark things as vetted or published", () => {
    const f = parseImport(evidence({ vettedAt: "2026-01-01", status: "ACCEPTED" }, { publish: true }));
    expect(JSON.stringify(f)).not.toMatch(/vettedAt|ACCEPTED|publish"/);
  });
  it("refuses links that aren't web addresses", () => {
    for (const url of ["javascript:alert(1)", "file:///etc/passwd", "not a link"]) expect(() => parseImport(evidence({ url }))).toThrow(/sources #1 url/);
  });
  it("requires a country and a known document type", () => {
    expect(() => parseImport(evidence({ country: undefined }))).toThrow(/country/);
    expect(() => parseImport(evidence({ docType: "NOVEL" }))).toThrow(/docType/);
  });
  it("limits the number of sources", () => {
    expect(() => parseImport(JSON.stringify({ fpHub: "evidence", sources: Array(MAX_SOURCES + 1).fill(source) }))).toThrow(/problem/);
  });
  it("reads insights and needs the preparation date", () => {
    const f = { fpHub: "insights", country: "Malawi", preparedAt: "2026-12-24T10:00:00.000Z", insights: [insight] };
    expect(parseImport(JSON.stringify(f))).toMatchObject({ fpHub: "insights", country: "Malawi" });
    expect(() => parseImport(JSON.stringify({ ...f, preparedAt: undefined }))).toThrow(/preparedAt/);
    expect(() => parseImport(JSON.stringify({ ...f, insights: [{ ...insight, theme: "SPORT" }] }))).toThrow(/theme/);
  });
  it("explains files that aren't for the hub", () => {
    expect(() => parseImport("{ cut")).toThrow(/cut off/);
    expect(() => parseImport("null")).toThrow(/isn't an evidence list/);
  });
  it("matches countries by name and lists the choices otherwise", () => {
    const scopes = [{ countryId: "m", name: "Malawi" }, { countryId: null, name: "Global" }];
    expect(matchScope(" malawi", scopes).countryId).toBe("m");
    expect(matchScope("Global", scopes).countryId).toBeNull();
    expect(() => matchScope("Atlantis", scopes)).toThrow(/Available: Malawi, Global/);
  });
});
