import { describe, expect, it } from "vitest";
import { checkReport, normUrl, scanSearchContent } from "@/lib/fp-hub/ai-research";
import { destructive, liveHubUrl } from "@/lib/fp-hub/db-diff";
import { buildTasks, taskSpec } from "@/lib/fp-hub/discovery";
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

  it("tells each search which links are already known, and searches deeply", () => {
    const [t] = buildTasks([{ id: "mw", name: "Malawi" }]);
    const spec = taskSpec(t, ["https://a.org/x.pdf"]);
    expect(spec.prompt).toContain("Country: Malawi");
    expect(spec.prompt).toContain("https://a.org/x.pdf");
    expect(spec.maxUses).toBeGreaterThanOrEqual(10);
    expect(spec.effort).toBe("high");
  });
});

describe("search results", () => {
  const blocks = [
    { type: "server_tool_use", name: "web_search", input: { query: "Malawi FP budget" } },
    { type: "web_search_tool_result", content: [{ type: "web_search_result", url: "https://example.org/brief.pdf" }] },
    {
      type: "tool_use",
      name: "report_sources",
      input: {
        overview: "x",
        sources: [
          { url: "http://example.org/brief.pdf/", title: "Budget brief", year: "2024", doc_type: "BUDGET_DOCUMENT", key_points: ["MK 1 billion"] },
          { url: "https://made-up.org/report.pdf", title: "Invented" },
          { url: "https://example.org/brief.pdf", title: "Duplicate" },
        ],
      },
    },
  ] as never;

  it("reads queries, seen links and the report", () => {
    const scan = scanSearchContent(blocks);
    expect(scan.searches).toEqual(["Malawi FP budget"]);
    expect(scan.seenUrls).toEqual(["https://example.org/brief.pdf"]);
    expect(scan.report?.sources).toHaveLength(3);
  });

  it("keeps only links that were in the actual search results, once each", () => {
    const scan = scanSearchContent(blocks);
    const out = checkReport(scan.report!, scan.seenUrls);
    expect(out.sources.map((s) => s.title)).toEqual(["Budget brief"]);
    expect(out.removed.map((r) => r.url)).toEqual(["https://made-up.org/report.pdf"]);
    expect(out.sources[0].year).toBe("2024");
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
