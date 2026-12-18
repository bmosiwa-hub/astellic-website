import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { compactRanges, deserialize, extractSheets, extractText, serialize } from "@/lib/fp-hub/extract";
import { checkFile, mimeFor, signatureMatches } from "@/lib/fp-hub/files";

describe("file rules", () => {
  it("accepts the five evidence formats by extension", () => {
    for (const n of ["a.pdf", "a.docx", "a.xlsx", "a.csv", "a.pptx", "a.xls", "a.doc", "a.ppt"]) expect(checkFile({ name: n, size: 10 }).ok).toBe(true);
    expect(checkFile({ name: "a.exe", size: 10 }).ok).toBe(false);
    expect(checkFile({ name: "a.pdf", size: 0 }).ok).toBe(false);
  });
  it("rejects contents that don't match the type", () => {
    const html = new TextEncoder().encode("<!DOCTYPE html><script>x</script>");
    expect(signatureMatches("text/csv", html)).toBe(false);
    expect(signatureMatches("text/csv", new TextEncoder().encode("Year,Amount\n2024,10"))).toBe(true);
    expect(signatureMatches("application/pdf", new TextEncoder().encode("MZ......"))).toBe(false);
    expect(signatureMatches(mimeFor("x.xlsx")!, new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]))).toBe(true);
  });
});

describe("segment storage", () => {
  it("round-trips segments with their locators", () => {
    const segs = [
      { locatorType: "PAGE" as const, locator: "p. 1", text: "Line one\nLine two" },
      { locatorType: "SHEET_CELL" as const, locator: "Sheet 'Budget'", text: "Row 4: FP | 100" },
    ];
    expect(deserialize(serialize(segs))).toEqual(segs);
    expect(deserialize(null)).toEqual([]);
  });
  it("summarises page ranges", () => {
    expect(compactRanges([1, 2, 3, 7, 9, 10])).toBe("pp. 1–3, p. 7, pp. 9–10");
  });
});

describe("spreadsheet extraction keeps row numbers and stored values", () => {
  it("xlsx: sheet name, spreadsheet row numbers, unrounded numbers", () => {
    const ws = XLSX.utils.aoa_to_sheet([
      ["Budget line", "FY2023/24"],
      [],
      ["Contraceptives", 1234567.891],
    ]);
    ws["!ref"] = "A1:B3";
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Recurrent");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    const r = extractSheets(buf, false);
    expect(r.segments[0].locator).toBe("Sheet 'Recurrent'");
    expect(r.segments[0].text).toContain("Row 1: Budget line | FY2023/24");
    expect(r.segments[0].text).toContain("Row 3: Contraceptives | 1234567.891");
    expect(r.segments[0].text).not.toContain("Row 2:");
  });
  it("csv: values stay exactly as written", () => {
    const r = extractSheets(Buffer.from("Code,Amount,Period\n00123,1/2,2023/24\n"), true);
    expect(r.segments[0].locator).toBe("CSV file");
    expect(r.segments[0].text).toContain("Row 2: 00123 | 1/2 | 2023/24");
  });
});

describe("PDF extraction", () => {
  it("gives one segment per page", async () => {
    const buf = readFileSync(path.resolve(__dirname, "../public/documents/Astellic_Perspectives_01_RB-PEA.pdf"));
    const r = await extractText(buf, "application/pdf");
    expect(r.segments.length).toBe(13);
    expect(r.segments[0].locator).toBe("p. 1");
    expect(r.segments[12].locator).toBe("p. 13");
    expect(r.warnings.join(" ")).toMatch(/page positions/);
  }, 30000);
});

import { applyScale, normaliseAmount } from "@/lib/fp-hub/amounts";

describe("amounts as reported", () => {
  it("normalises common formats and rejects ambiguous ones", () => {
    expect(normaliseAmount("1,234.50")).toBe("1234.50");
    expect(normaliseAmount("1 234 567")).toBe("1234567");
    expect(normaliseAmount("(1,000)")).toBe("-1000");
    expect(normaliseAmount("-0")).toBe("0");
    expect(normaliseAmount("1.234.567")).toBeNull();
    expect(normaliseAmount("1,23")).toBeNull();
    expect(normaliseAmount("12abc")).toBeNull();
    expect(normaliseAmount("")).toBeNull();
  });
  it("applies the stated scale exactly", () => {
    expect(applyScale("2.5", "billions")).toBe("2500000000");
    expect(applyScale("0.0001", "millions")).toBe("100");
    expect(applyScale("1.23456789", "thousands")).toBe("1234.56789");
    expect(applyScale("-3", "millions")).toBe("-3000000");
    expect(applyScale("7", "units")).toBe("7");
  });
});

import { csvCell, toCsv } from "@/lib/fp-hub/csv";

describe("CSV export", () => {
  it("neutralises formulas but keeps numbers and quotes text safely", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell("+cmd")).toBe("'+cmd");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("-1500")).toBe("-1500");
    expect(csvCell("- note")).toBe("'- note");
    expect(csvCell("a, b")).toBe('"a, b"');
    expect(csvCell(null)).toBe("");
    expect(toCsv(["A"], [["x"]])).toBe("﻿A\r\nx\r\n");
  });
});
