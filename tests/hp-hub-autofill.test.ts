import { deflateSync, deflateRawSync } from "zlib";
import { describe, expect, it } from "vitest";
import { decodePdfString, extractDocx, extractPdf, extractRaw } from "@/lib/hp-hub/extract";
import { deriveMetadata, titleFromFileName, type AutofillRefs } from "@/lib/hp-hub/autofill";
import { SEED_DOCUMENT_TYPES, SEED_THEMES } from "@/lib/hp-hub/constants";

const refs: AutofillRefs = {
  countries: ["Malawi", "Kenya", "Zambia"].map((n) => ({ id: `c-${n}`, name: n })),
  types: SEED_DOCUMENT_TYPES.map((n) => ({ id: `t-${n}`, name: n })),
  themes: SEED_THEMES.map((n) => ({ id: `th-${n}`, name: n })),
  publishers: [{ id: "p-moh", name: "Ministry of Health", acronym: "MOH" }],
};

/** A small but structurally real PDF: Info dictionary plus one Flate-compressed page. */
function makePdf(lines: string[], info: string): Buffer {
  const ops = ["BT /F1 12 Tf"];
  let y = 760;
  for (const l of lines) {
    ops.push(`1 0 0 1 72 ${y} Tm (${l.replace(/[()\\]/g, "\\$&")}) Tj`);
    y -= 18;
  }
  ops.push("ET");
  const content = deflateSync(Buffer.from(ops.join("\n"), "latin1"));
  const parts = [
    Buffer.from("%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n"),
    Buffer.from("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n"),
    Buffer.from("3 0 obj\n<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>\nendobj\n"),
    Buffer.from(`4 0 obj\n<< /Length ${content.length} /Filter /FlateDecode >>\nstream\n`),
    content,
    Buffer.from("\nendstream\nendobj\n"),
    Buffer.from(`5 0 obj\n${info}\nendobj\n`),
    Buffer.from("trailer\n<< /Root 1 0 R /Info 5 0 R >>\n%%EOF\n"),
  ];
  return Buffer.concat(parts);
}

/** A minimal .docx: a zip with deflated core.xml and document.xml entries. */
function makeDocx(entries: Record<string, string>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(entries)) {
    const data = deflateRawSync(Buffer.from(text, "utf8"));
    const nameBuf = Buffer.from(name, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt16LE(nameBuf.length, 26);
    locals.push(local, nameBuf, data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(Object.keys(entries).length, 8);
  eocd.writeUInt16LE(Object.keys(entries).length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

const BODY = [
  "Executive Summary",
  "",
  "This plan sets out how Malawi will expand malaria prevention and treatment, strengthen malaria surveillance and reach every district with malaria services by 2030.",
];

describe("decodePdfString", () => {
  it("decodes escapes, octal and UTF-16 hex strings", () => {
    expect(decodePdfString("(Plan \\(draft\\) \\050x\\051)")).toBe("Plan (draft) (x)");
    expect(decodePdfString("<FEFF004D0061006C006100770069>")).toBe("Malawi");
  });
});

describe("extractPdf", () => {
  it("reads the Info dictionary and page text", () => {
    const pdf = makePdf(
      ["Government of Malawi", "Ministry of Health", "NATIONAL MALARIA", "STRATEGIC PLAN", "2023-2030"],
      "<< /Title (Malaria plan) /Author (Jane Banda) /CreationDate (D:20230412120000) /Producer (Test) >>",
    );
    const raw = extractPdf(pdf);
    expect(raw.title).toBe("Malaria plan");
    expect(raw.author).toBe("Jane Banda");
    expect(raw.created).toContain("2023");
    expect(raw.text.split("\n").slice(0, 4)).toEqual(["Government of Malawi", "Ministry of Health", "NATIONAL MALARIA", "STRATEGIC PLAN"]);
  });

  it("never throws on junk", () => {
    expect(extractRaw(Buffer.from("%PDF-1.4 garbage stream\nxx"), "application/pdf").text).toBe("");
    expect(extractRaw(Buffer.from("not a zip"), "application/vnd.openxmlformats-officedocument.wordprocessingml.document").text).toBe("");
  });
});

describe("extractDocx", () => {
  it("reads core properties and body text", () => {
    const docx = makeDocx({
      "docProps/core.xml": `<cp:coreProperties><dc:title>Community Health Strategy</dc:title><dc:creator>Ministry of Health</dc:creator><cp:keywords>community health; HSAs</cp:keywords></cp:coreProperties>`,
      "word/document.xml": `<w:document><w:body><w:p><w:r><w:t>Community Health Strategy 2024&#8211;2029</w:t></w:r></w:p><w:p><w:r><w:t>Malawi &amp; partners</w:t></w:r></w:p></w:body></w:document>`,
    });
    const raw = extractDocx(docx);
    expect(raw.title).toBe("Community Health Strategy");
    expect(raw.keywords).toBe("community health; HSAs");
    expect(raw.text).toContain("Malawi & partners");
  });
});

describe("deriveMetadata", () => {
  it("fills title, period, country, type, publisher, themes and description from a PDF", () => {
    const lines = ["Government of Malawi", "Ministry of Health", "NATIONAL MALARIA", "STRATEGIC PLAN", "2023-2030", ...BODY, ...Array(6).fill("Malaria malaria malaria control in Malawi districts and communities.")];
    const raw = extractPdf(makePdf(lines, "<< /Title (Untitled) /Producer (Test) >>"));
    const d = deriveMetadata(raw, "nmsp_final.pdf", refs);
    expect(d.title).toBe("National Malaria Strategic Plan");
    expect(d.startYear).toBe(2023);
    expect(d.endYear).toBe(2030);
    expect(d.publicationYear).toBe(2023);
    expect(d.countryId).toBe("c-Malawi");
    expect(d.documentTypeId).toBe("t-Strategic Plan");
    expect(d.publisherId).toBe("p-moh");
    expect(d.themeIds[0]).toBe("th-Malaria");
    expect(d.description).toMatch(/^This plan sets out/);
    expect(d.language).toBe("English");
    expect(d.textFound).toBe(true);
  });

  it("falls back to the file name when the file has no readable text", () => {
    const d = deriveMetadata({ text: "" }, "Malawi_Nutrition_Policy_2018.pdf", refs);
    expect(d.title).toBe("Malawi Nutrition Policy 2018");
    expect(d.publicationYear).toBe(2018);
    expect(d.countryId).toBe("c-Malawi");
    expect(d.documentTypeId).toBe("t-Policy");
    expect(d.themeIds).toEqual(["th-Nutrition"]);
    expect(d.textFound).toBe(false);
    expect(d.filled).toContain("title (from the file name)");
  });

  it("does not invent a country, publisher or authors", () => {
    const d = deriveMetadata({ text: "", author: "HP_Administrator" }, "scan0001.pdf", refs);
    expect(d.countryId).toBeUndefined();
    expect(d.publisherId).toBeUndefined();
    expect(d.newPublisherName).toBeUndefined();
    expect(d.authors).toEqual([]);
  });

  it("reads the first type named in the title", () => {
    const d = deriveMetadata({ text: "" }, "Needs assessment for the WHO Framework Convention in Kenya.pdf", refs);
    expect(d.documentTypeId).toBe("t-Assessment");
    expect(d.countryId).toBe("c-Kenya");
  });
});

describe("titleFromFileName", () => {
  it("cleans separators and case", () => {
    expect(titleFromFileName("malawi-health-sector-strategic-plan-iii-hssp-iii.pdf")).toBe("Malawi Health Sector Strategic Plan III HSSP III");
    expect(titleFromFileName("HIV_Testing_Guidelines_2022.docx")).toBe("HIV Testing Guidelines 2022");
  });
});

describe("buildDraftInput", () => {
  it("produces a valid restricted draft even when the file gives almost nothing", async () => {
    const { buildDraftInput, PLACEHOLDER_PUBLISHER } = await import("@/lib/hp-hub/admin/bulk-draft");
    const auto = deriveMetadata({ text: "" }, "scan0001.pdf", refs);
    const { parsed, missing } = buildDraftInput({ auto, refs, fallbackCountryId: "c-Zambia", fileAuthor: "HP_Administrator", today: "2026-11-29" });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.countryId).toBe("c-Zambia");
    expect(parsed.data.documentTypeId).toBe("t-Other");
    expect(parsed.data.newPublisherName).toBe(PLACEHOLDER_PUBLISHER);
    expect(parsed.data.accessType).toBe("RESTRICTED");
    expect(parsed.data.permissionStatus).toBe("UNKNOWN");
    expect(missing).toEqual(["country", "document type", "publisher", "publication year", "themes", "description"]);
    expect(parsed.data.notes).toContain('File properties list the author as "HP_Administrator"');
  });

  it("keeps everything read from a full PDF", async () => {
    const { buildDraftInput } = await import("@/lib/hp-hub/admin/bulk-draft");
    const lines = ["Ministry of Health", "NATIONAL MALARIA STRATEGIC PLAN", "2023-2030", ...BODY, ...Array(6).fill("Malaria control in Malawi districts.")];
    const auto = deriveMetadata(extractPdf(makePdf(lines, "<< /Producer (Test) >>")), "plan.pdf", refs);
    const { parsed, missing } = buildDraftInput({ auto, refs, duplicateOf: { id: "d1", title: "National Malaria Strategic Plan" } });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data).toMatchObject({ title: "National Malaria Strategic Plan", startYear: 2023, endYear: 2030, publisherId: "p-moh", primaryThemeId: "th-Malaria" });
    expect(missing).toEqual([]);
    expect(parsed.data.notes).toContain("Possible duplicate");
  });
});
