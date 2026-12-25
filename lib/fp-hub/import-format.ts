/**
 * Files prepared outside the hub (e.g. in the Claude app) that an administrator
 * can load: a list of sources found online, draft evidence summaries, or a draft
 * insight (a snapshot synthesised from the evidence). Pure functions
 * (no I/O), unit-tested. A file only ever adds unvetted sources or drafts, and
 * nothing in it can say otherwise: unknown fields are ignored.
 * The format is documented in docs/fp-hub/IMPORT.md.
 */
import * as z from "zod/v4";
import { DOC_TYPE_LABELS, INSIGHT_THEMES } from "./constants";
import { SNAPSHOT_LEVELS, SNAPSHOT_TOPICS } from "./snapshot";

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
export const MAX_SOURCES = 60;
export const MAX_INSIGHTS = 40;

const SourceOut = z.object({
  ref: z.string().describe("DOC-xxxxx of the passage."),
  locator: z.string().describe("The passage's locator exactly as given."),
  quote: z.string().describe("Exact words from that passage, copied character for character."),
});

export const InsightsOut = z.object({
  insights: z.array(
    z.object({
      kind: z.enum(["FINDING", "GAP"]),
      theme: z.enum(Object.keys(INSIGHT_THEMES) as [string, ...string[]]),
      headline: z.string().describe("The insight in one plain sentence, under 25 words."),
      body: z.string().describe("Two to five sentences explaining it."),
      implication: z.string().describe("One or two sentences on why it matters for FP financing decisions."),
      replaces: z.string().nullable().describe("INS-xxxxx of the published insight this updates, or null if it is new."),
      sources: z.array(SourceOut).describe("Evidence for the insight. Empty only for a GAP."),
      chart: z
        .object({
          title: z.string(),
          unit: z.string().describe("The one unit all values share, e.g. 'MK million'."),
          points: z.array(z.object({ label: z.string(), value: z.string().describe("The number as printed in the quote, digits only, e.g. '770'."), source: SourceOut })),
        })
        .nullable()
        .describe("Two to eight directly comparable figures, or null."),
    }),
  ),
});

const keys = (o: Record<string, unknown>) => z.enum(Object.keys(o) as [string, ...string[]]);
const ChartOut = InsightsOut.shape.insights.element.shape.chart;

export const SnapshotOut = z.object({
  title: z.string().trim().min(1).describe("The main message in one plain sentence, under 20 words."),
  bottomLine: z.string().trim().min(1).describe("Two to four sentences a minister could read alone: where FP financing stands, why, and what is at stake."),
  figures: z
    .array(
      z.object({
        label: z.string().describe("What the figure measures, including the stage (needed, allocated, released, spent)."),
        value: z.string().describe("As printed in the quote, with currency or unit, e.g. 'US$11.4 million'."),
        period: z.string().describe("The year or financial year it refers to, or 'Year not stated'."),
        source: SourceOut,
      }),
    )
    .max(8)
    .describe("Three to eight figures that matter most."),
  sections: z
    .array(
      z.object({
        topic: keys(SNAPSHOT_TOPICS),
        headline: z.string().describe("The conclusion on this topic in one sentence."),
        text: z.string().describe("One short paragraph that brings the sources together."),
        sources: z.array(SourceOut),
        chart: ChartOut,
      }),
    )
    .min(1)
    .max(12)
    .describe("One section per topic the evidence covers. Leave out topics it doesn't."),
  comparison: z
    .object({
      title: z.string(),
      note: z.string().describe("Differences a reader must know: years, currencies, scope."),
      columns: z.array(z.string()).min(1).max(5),
      rows: z.array(z.object({ country: z.string(), cells: z.array(z.object({ value: z.string(), period: z.string(), source: SourceOut }).nullable()) })).min(2).max(40),
    })
    .nullable()
    .describe("For more than one country: the same measures side by side; null cells where there is no evidence. Otherwise null."),
  considerations: z.array(z.object({ text: z.string(), sources: z.array(SourceOut) })).max(8).describe("Three to six points for decision that follow from the evidence."),
  gaps: z.array(z.string()).max(8).describe("Important questions this evidence cannot answer."),
});

const SnapshotFile = z.object({
  fpHub: z.literal("snapshot"),
  level: keys(SNAPSHOT_LEVELS),
  area: z.string().trim().max(120).nullish(),
  countries: z.array(z.string().trim().min(1)).max(60),
  preparedAt: z.iso.datetime(),
  snapshot: SnapshotOut,
});

const EvidenceFile = z.object({
  fpHub: z.literal("evidence"),
  sources: z
    .array(
      z.object({
        url: z.url({ protocol: /^https?$/ }).max(2000),
        title: z.string().trim().min(1).max(500),
        country: z.string().trim().min(1),
        publisher: z.string().nullish(),
        year: z.union([z.string(), z.number()]).nullish(),
        docType: z.enum(Object.keys(DOC_TYPE_LABELS) as [string, ...string[]]),
        summary: z.string().nullish(),
        keyPoints: z.array(z.string()).nullish(),
      }),
    )
    .min(1)
    .max(MAX_SOURCES),
});

const InsightsFile = z.object({
  fpHub: z.literal("insights"),
  country: z.string().trim().min(1),
  preparedAt: z.iso.datetime(),
  insights: InsightsOut.shape.insights.min(1).max(MAX_INSIGHTS),
});

export type EvidenceImport = z.infer<typeof EvidenceFile>;
export type InsightsImport = z.infer<typeof InsightsFile>;
export type SnapshotImport = z.infer<typeof SnapshotFile>;

export class ImportError extends Error {}

/** Reads and validates a file. Throws ImportError with a message a person can act on. */
export function parseImport(text: string): EvidenceImport | InsightsImport | SnapshotImport {
  let json: unknown;
  try {
    json = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new ImportError("This isn't a hub import file (it should end in .json), or it was cut off.");
  }
  const kind = (json as { fpHub?: unknown } | null)?.fpHub;
  const format = kind === "evidence" ? EvidenceFile : kind === "insights" ? InsightsFile : kind === "snapshot" ? SnapshotFile : null;
  if (!format) throw new ImportError("This file isn't an evidence list, summaries or insight file made for the hub.");
  const r = format.safeParse(json);
  if (r.success) return r.data;
  const shown = r.error.issues.slice(0, 3).map((i) => `${i.path.map((p) => (typeof p === "number" ? `#${p + 1}` : String(p))).join(" ") || "file"}: ${i.message}`);
  throw new ImportError(`The file has a problem. ${shown.join("; ")}${r.error.issues.length > 3 ? `; and ${r.error.issues.length - 3} more` : ""}`);
}

/** The country a file names, among those available. "Global" means cross-country. */
export function matchScope<T extends { countryId: string | null; name: string }>(name: string, scopes: T[]): T {
  const s = scopes.find((x) => x.name.toLowerCase() === name.trim().toLowerCase());
  if (!s) throw new ImportError(`The hub has no country called “${name.slice(0, 80)}” that you can use. Available: ${scopes.map((x) => x.name).join(", ")}.`);
  return s;
}

/** A country's name with its ISO 3166-1 alpha-3 code. */
export const validCountry = (name: string, isoCode: string): boolean => /^\p{L}[\p{L} .,'’()-]{2,59}$/u.test(name) && name.toLowerCase() !== "global" && /^[A-Z]{3}$/.test(isoCode);
