/**
 * Queries for the public hub at /fp_financing_hub (no sign-in).
 *
 * Shown: published insights, and the vetted documents behind them, never
 * confidential or deleted ones, and only evidence entries a reviewer has validated (Approved
 * or Amended). Pending, rejected and superseded entries never appear.
 */
import type { Prisma } from "@prisma/client";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { insightDocRefs } from "./insights";

export const PUBLIC_DOC_WHERE = { publicListed: true, vettedAt: { not: null }, confidential: false, deletedAt: null } satisfies Prisma.FpSourceDocumentWhereInput;
export const VALIDATED = ["APPROVED", "AMENDED"] as const;

/** Off search engines until FP_HUB_INDEXING=true (like HP-Hub before launch). */
export function fpHubIndexable(): boolean {
  return process.env.FP_HUB_INDEXING === "true";
}

/** The database may not be set up in some environments (e.g. a local build). */
export function fpPublicAvailable(): boolean {
  return Boolean(process.env.FP_HUB_DATABASE_URL?.trim());
}

export async function publicCountries() {
  const rows = await prisma.fpCountry.findMany({
    where: { archived: false, name: { not: null }, documents: { some: PUBLIC_DOC_WHERE } },
    select: { id: true, name: true, isoCode: true },
    orderBy: { sortOrder: "asc" },
  });
  return rows.map((r) => ({ id: r.id, name: r.name!, code: (r.isoCode ?? r.id).toLowerCase() }));
}

export async function listPublicDocuments(f: { q?: string; countryId?: string | null; global?: boolean; type?: string }) {
  const q = f.q?.trim().slice(0, 200);
  const where: Prisma.FpSourceDocumentWhereInput = {
    ...PUBLIC_DOC_WHERE,
    ...(f.global ? { countryId: null } : f.countryId ? { countryId: f.countryId } : {}),
    ...(f.type ? { docType: f.type as never } : {}),
    ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" } }, { publisher: { contains: q, mode: "insensitive" } }] } : {}),
  };
  const docs = await prisma.fpSourceDocument.findMany({
    where,
    orderBy: [{ publicationYear: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    take: 500,
    select: {
      id: true,
      ref: true,
      title: true,
      publisher: true,
      publicationYear: true,
      docType: true,
      sourceUrl: true,
      thumbnailPath: true,
      country: { select: { name: true } },
      _count: { select: { extracts: { where: { status: { in: [...VALIDATED] } } } } },
    },
  });
  return docs;
}

export async function getPublicDocument(ref: string) {
  if (!/^DOC-\d{1,8}$/.test(ref)) return null;
  const doc = await prisma.fpSourceDocument.findFirst({
    where: { ref, ...PUBLIC_DOC_WHERE },
    select: {
      id: true,
      ref: true,
      title: true,
      publisher: true,
      publicationYear: true,
      docType: true,
      sourceUrl: true,
      thumbnailPath: true,
      createdAt: true,
      country: { select: { name: true } },
      extracts: {
        where: { status: { in: [...VALIDATED] } },
        orderBy: { ref: "asc" },
        select: { id: true, ref: true, kind: true, statementType: true, thematicCategory: true, summary: true, originalValue: true, currentValue: true, status: true, locatorType: true, locator: true, quote: true, reviewedAt: true },
      },
      _count: { select: { extracts: { where: { status: { in: ["PENDING_REVIEW", "REQUIRES_VALIDATION"] } } } } },
    },
  });
  return doc;
}

/**
 * Published insights whose every source is still vetted public evidence.
 * Withdrawing a document therefore hides the insights that rely on it.
 */
export async function publicInsights() {
  const [rows, docs] = await Promise.all([
    prisma.fpInsight.findMany({
      where: { status: "PUBLISHED" },
      orderBy: [{ publishedAt: "desc" }, { ref: "asc" }],
      take: 500,
      select: { id: true, ref: true, countryId: true, country: { select: { name: true, isoCode: true, sortOrder: true } }, kind: true, theme: true, headline: true, body: true, implication: true, chart: true, sources: true, publishedAt: true },
    }),
    prisma.fpSourceDocument.findMany({ where: PUBLIC_DOC_WHERE, select: { ref: true, title: true, publisher: true, publicationYear: true } }),
  ]);
  const map = Object.fromEntries(docs.map((d) => [d.ref, { ref: d.ref, title: d.title, publisher: d.publisher, year: d.publicationYear, href: `/fp_financing_hub/sources/${d.ref}` }]));
  return { insights: rows.filter((r) => insightDocRefs(r).every((ref) => ref in map)), docs: map };
}
