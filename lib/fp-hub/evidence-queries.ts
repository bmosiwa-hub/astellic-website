/**
 * Library and register queries. Every query is limited to the member's
 * countries (plus cross-country documents). The register page and its CSV
 * export share one filter definition, so an export is exactly what was shown.
 */
import type { Prisma } from "@prisma/client";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { SCOPE_LABELS, STAGE_LABELS } from "./constants";
import type { FpAccessScope } from "./permissions";

type SP = Record<string, string | string[] | undefined>;
const one = (sp: SP, k: string) => {
  const v = sp[k];
  return (Array.isArray(v) ? v[0] : v)?.trim() || "";
};

/** Countries visible to the member, as a where-fragment on a nullable countryId. */
function scopeWhere(scope: FpAccessScope): { OR?: Array<{ countryId: null } | { countryId: { in: string[] } }> } {
  return scope.allCountries ? {} : { OR: [{ countryId: null }, { countryId: { in: scope.countryIds } }] };
}

export interface DocFilters {
  country: string; // id | "global" | ""
  type: string;
  theme: string;
  year: string;
  q: string;
}

export function docFilters(sp: SP): DocFilters {
  return { country: one(sp, "country"), type: one(sp, "type"), theme: one(sp, "theme"), year: one(sp, "year"), q: one(sp, "q").slice(0, 200) };
}

export async function listDocuments(scope: FpAccessScope, f: DocFilters) {
  const where: Prisma.FpSourceDocumentWhereInput = {
    deletedAt: null,
    AND: [
      scopeWhere(scope),
      f.country === "global" ? { countryId: null } : f.country ? { countryId: f.country } : {},
      f.type ? { docType: f.type as never } : {},
      f.theme ? { themes: { has: f.theme } } : {},
      /^\d{4}$/.test(f.year) ? { publicationYear: Number(f.year) } : {},
      f.q
        ? {
            OR: [
              { title: { contains: f.q, mode: "insensitive" } },
              { publisher: { contains: f.q, mode: "insensitive" } },
              { ref: { contains: f.q, mode: "insensitive" } },
              { extractedText: { contains: f.q, mode: "insensitive" } },
            ],
          }
        : {},
    ],
  };
  return prisma.fpSourceDocument.findMany({
    where,
    orderBy: [{ createdAt: "desc" }],
    take: 300,
    select: {
      id: true,
      ref: true,
      title: true,
      publisher: true,
      publicationDate: true,
      publicationYear: true,
      reportingPeriod: true,
      docType: true,
      fileKind: true,
      themes: true,
      textStatus: true,
      aiProcessingAllowed: true,
      country: { select: { name: true, slotLabel: true } },
      _count: { select: { extracts: true } },
    },
  });
}

export interface RegisterFilters {
  country: string;
  status: string;
  kind: string;
  theme: string;
  statement: string;
  doc: string;
  q: string;
}

export function registerFilters(sp: SP): RegisterFilters {
  return {
    country: one(sp, "country"),
    status: one(sp, "status"),
    kind: one(sp, "kind"),
    theme: one(sp, "theme"),
    statement: one(sp, "statement"),
    doc: one(sp, "doc"),
    q: one(sp, "q").slice(0, 200),
  };
}

export function registerWhere(scope: FpAccessScope, f: RegisterFilters): Prisma.FpEvidenceExtractWhereInput {
  return {
    AND: [
      scopeWhere(scope),
      f.country === "global" ? { countryId: null } : f.country ? { countryId: f.country } : {},
      f.status ? { status: f.status as never } : {},
      f.kind ? { kind: f.kind as never } : {},
      f.theme ? { thematicCategory: f.theme } : {},
      f.statement ? { statementType: f.statement as never } : {},
      f.doc ? { documentId: f.doc } : {},
      f.q
        ? {
            OR: [
              { summary: { contains: f.q, mode: "insensitive" } },
              { quote: { contains: f.q, mode: "insensitive" } },
              { ref: { contains: f.q, mode: "insensitive" } },
              { locator: { contains: f.q, mode: "insensitive" } },
              { document: { title: { contains: f.q, mode: "insensitive" } } },
            ],
          }
        : {},
    ],
  };
}

export const registerSelect = {
  id: true,
  ref: true,
  locatorType: true,
  locator: true,
  quote: true,
  kind: true,
  statementType: true,
  thematicCategory: true,
  summary: true,
  originalValue: true,
  currentValue: true,
  origin: true,
  confidence: true,
  status: true,
  reviewedAt: true,
  notes: true,
  createdAt: true,
  country: { select: { name: true, slotLabel: true } },
  reviewer: { select: { user: { select: { name: true } } } },
  document: {
    select: {
      id: true,
      ref: true,
      title: true,
      publisher: true,
      publicationDate: true,
      publicationYear: true,
      reportingPeriod: true,
      docType: true,
      sourceUrl: true,
      fileName: true,
    },
  },
} satisfies Prisma.FpEvidenceExtractSelect;

export async function listRegister(scope: FpAccessScope, f: RegisterFilters, take = 500) {
  return prisma.fpEvidenceExtract.findMany({ where: registerWhere(scope, f), orderBy: { ref: "desc" }, take, select: registerSelect });
}

export type RegisterRow = Awaited<ReturnType<typeof listRegister>>[number];

/** The value a reader should see: the reviewed value if any, else the original. */
export function effectiveValue(r: Pick<RegisterRow, "currentValue" | "originalValue">): Record<string, unknown> {
  return ((r.currentValue ?? r.originalValue) as Record<string, unknown>) ?? {};
}

/** One-line rendering of a structured value, never inventing missing parts. */
export function valueLine(v: Record<string, unknown>): string {
  if (v.amount) {
    const parts = [
      v.currency ? String(v.currency) : "[currency not stated]",
      String(v.amountAsReported ?? v.amount),
      v.scale && v.scale !== "units" ? String(v.scale).replace(/s$/, "") : "",
    ].filter(Boolean);
    const extra = [v.stage && ((STAGE_LABELS as Record<string, string>)[String(v.stage)] ?? v.stage), v.scope && (SCOPE_LABELS[String(v.scope)] ?? v.scope), v.period].filter(Boolean).map(String);
    return `${parts.join(" ")}${extra.length ? ` (${extra.join(", ")})` : ""}`;
  }
  if (v.value) return [v.value, /%$/.test(String(v.value)) && /^(%|per ?cent|percent)$/i.test(String(v.unit ?? "")) ? null : v.unit, v.population ? `– ${v.population}` : "", v.period ? `(${v.period})` : ""].filter(Boolean).join(" ");
  return "";
}

export function pubDate(d: { publicationDate: Date | null; publicationYear: number | null }): string {
  if (d.publicationDate) return d.publicationDate.toISOString().slice(0, 10);
  return d.publicationYear ? String(d.publicationYear) : "";
}
