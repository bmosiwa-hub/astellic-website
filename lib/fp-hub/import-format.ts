/**
 * Files prepared outside the hub (e.g. in the Claude app) that an administrator
 * can load: a list of sources found online, or draft insights. Pure functions
 * (no I/O), unit-tested. A file only ever adds unvetted sources or drafts, and
 * nothing in it can say otherwise: unknown fields are ignored.
 * The format is documented in docs/fp-hub/IMPORT.md.
 */
import * as z from "zod/v4";
import { DOC_TYPE_LABELS, INSIGHT_THEMES } from "./constants";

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

export class ImportError extends Error {}

/** Reads and validates a file. Throws ImportError with a message a person can act on. */
export function parseImport(text: string): EvidenceImport | InsightsImport {
  let json: unknown;
  try {
    json = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new ImportError("This isn't a hub import file (it should end in .json), or it was cut off.");
  }
  const kind = (json as { fpHub?: unknown } | null)?.fpHub;
  if (kind !== "evidence" && kind !== "insights") throw new ImportError("This file isn't an evidence list or insights file made for the hub.");
  const r = kind === "evidence" ? EvidenceFile.safeParse(json) : InsightsFile.safeParse(json);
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
