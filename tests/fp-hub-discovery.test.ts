import { describe, expect, it } from "vitest";
import { destructive, liveHubUrl } from "@/lib/fp-hub/db-diff";
import { buildTasks } from "@/lib/fp-hub/discovery";
import { checkReport, normUrl } from "@/lib/fp-hub/found-sources";
import { pageImage } from "@/lib/fp-hub/web-text";

describe("discovery tasks", () => {
  it("makes five targeted searches per named country plus three global ones", () => {
    const tasks = buildTasks([
      { id: "mw", name: "Malawi" },
      { id: "zm", name: "Zambia" },
    ]);
    expect(tasks).toHaveLength(13);
    expect(tasks.filter((t) => t.countryId === "mw")).toHaveLength(5);
    expect(tasks.filter((t) => t.countryId === null)).toHaveLength(3);
    expect(new Set(tasks.map((t) => t.key)).size).toBe(13);
    expect(tasks.every((t) => t.status === "PENDING")).toBe(true);
  });
});

describe("found sources", () => {
  it("keeps only the links given, once each, and drops malformed values", () => {
    const out = checkReport(
      {
        sources: [
          { url: "http://example.org/brief.pdf/", title: "Budget brief", year: "2024", doc_type: "BUDGET_DOCUMENT", key_points: ["MK 1 billion"] },
          { url: "https://made-up.org/report.pdf", title: "Not in the list" },
          { url: "https://example.org/brief.pdf", title: "Duplicate" },
          { url: "https://example.org/b", year: "about 2020", doc_type: "NOPE" },
        ],
      },
      ["https://example.org/brief.pdf", "https://example.org/b"],
    );
    expect(out.map((s) => s.title)).toEqual(["Budget brief", "https://example.org/b"]);
    expect(out[0]).toMatchObject({ year: "2024", docType: "BUDGET_DOCUMENT", keyPoints: ["MK 1 billion"] });
    expect(out[1]).toMatchObject({ year: "", docType: "OTHER", keyPoints: [] });
  });

  it("compares links ignoring http/https, case, fragments and trailing slashes", () => {
    expect(normUrl("HTTP://Example.org/A/#top")).toBe(normUrl("https://example.org/a"));
  });
});

describe("page preview images", () => {
  it("finds og:image and makes it absolute", () => {
    const html = `<html><head><meta content="/img/cover.jpg" property="og:image"></head></html>`;
    expect(pageImage(html, "https://site.org/report/")).toBe("https://site.org/img/cover.jpg");
  });
  it("returns null when there is none", () => {
    expect(pageImage("<html><head><title>x</title></head></html>", "https://site.org/")).toBeNull();
  });
});

describe("database update safety", () => {
  it("allows additions, including links with ON DELETE rules", () => {
    const sql = `CREATE TABLE "FpCandidate" ("id" TEXT NOT NULL);\nALTER TABLE "FpSourceDocument" ADD COLUMN "publicListed" BOOLEAN NOT NULL DEFAULT false;\nALTER TABLE "FpCandidate" ADD CONSTRAINT "x" FOREIGN KEY ("runId") REFERENCES "FpDiscoveryRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;\n`;
    expect(destructive(sql)).toEqual([]);
  });
  it("refuses anything that drops, renames or narrows", () => {
    expect(destructive(`ALTER TABLE "A" DROP COLUMN "b";\n`)).toHaveLength(1);
    expect(destructive(`ALTER TABLE "A" RENAME COLUMN "b" TO "c";\n`)).toHaveLength(1);
    expect(destructive(`ALTER TABLE "A" ALTER COLUMN "b" SET NOT NULL;\n`)).toHaveLength(1);
    expect(destructive(`DROP TABLE "A";\n`)).toHaveLength(1);
  });
});

describe("live hub connection string", () => {
  const local = "postgresql://u:p@ep-local-pooler.neon.tech/fphub_local";
  const site = "postgresql://u:p@ep-local.neon.tech/neondb";
  it("accepts the string alone or as copied from an env snippet", () => {
    const live = "postgresql://u:p@ep-live.neon.tech/neondb?sslmode=require";
    expect(liveHubUrl(` ${live} `, local, site)).toBe(live);
    expect(liveHubUrl(`DATABASE_URL="${live}"`, local, site)).toBe(live);
  });
  it("refuses the local and website databases, pooled or not, and masked or wrong values", () => {
    expect(() => liveHubUrl("postgresql://u:p@ep-local.neon.tech/fphub_local", local, site)).toThrow("local test");
    expect(() => liveHubUrl("postgresql://u:p@ep-local-pooler.neon.tech/neondb", local, site)).toThrow("website");
    expect(() => liveHubUrl("postgresql://u:*****@ep-live.neon.tech/neondb", local, site)).toThrow("Show secret");
    expect(() => liveHubUrl("hello", local, site)).toThrow("connection string");
  });
});
