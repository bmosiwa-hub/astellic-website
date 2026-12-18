/** Read-side helpers for the financing database (server only). */
import type { Prisma } from "@prisma/client";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import type { FpActor } from "./auth";
import { SCOPE_LABELS, STAGE_LABELS } from "./constants";
import { canAccessCountry, countryFilter } from "./permissions";

export interface FinFilters {
  country?: string;
  stage?: string;
  scope?: string;
  status?: string; // "validated" | "pending" | "all" | a status code
  source?: string;
  period?: string;
  q?: string;
}

export function finFilters(sp: Record<string, string | undefined>): FinFilters {
  const pick = (k: string, max = 80) => (sp[k] ?? "").trim().slice(0, max) || undefined;
  return { country: pick("country"), stage: pick("stage"), scope: pick("scope"), status: pick("status") ?? "current", source: pick("source"), period: pick("period"), q: pick("q", 100) };
}

function countryWhere(actor: FpActor, country?: string) {
  if (country) return canAccessCountry(actor.scope, country) ? { countryId: country } : { countryId: "__none__" };
  return countryFilter(actor.scope);
}

function statusWhere(status?: string) {
  switch (status) {
    case "validated":
      return { status: { in: ["APPROVED", "AMENDED"] } };
    case "pending":
      return { status: { in: ["PENDING_REVIEW", "REQUIRES_VALIDATION"] } };
    case "all":
      return {};
    case undefined:
    case "current":
      return { status: { not: "SUPERSEDED" } };
    default:
      return { status };
  }
}

export function financingWhere(actor: FpActor, f: FinFilters): Prisma.FpFinancingRecordWhereInput {
  const and: Prisma.FpFinancingRecordWhereInput[] = [countryWhere(actor, f.country) as Prisma.FpFinancingRecordWhereInput, statusWhere(f.status) as Prisma.FpFinancingRecordWhereInput];
  if (f.stage && f.stage in STAGE_LABELS) and.push({ stage: f.stage as never });
  if (f.scope && f.scope in SCOPE_LABELS) and.push({ scope: f.scope as never });
  if (f.source) and.push({ sourceId: f.source });
  if (f.period) and.push({ OR: [{ financialYear: { label: f.period } }, { reportingPeriod: f.period }] });
  if (f.q) and.push({ OR: [{ ref: { contains: f.q, mode: "insensitive" } }, { recipient: { contains: f.q, mode: "insensitive" } }, { notes: { contains: f.q, mode: "insensitive" } }, { expenditureCategory: { contains: f.q, mode: "insensitive" } }] });
  return { AND: and };
}

export const financingInclude = {
  country: { select: { id: true, name: true, slotLabel: true } },
  financialYear: { select: { id: true, label: true } },
  source: { select: { id: true, name: true, isDomestic: true, sourceType: true } },
  agent: { select: { id: true, name: true } },
  document: { select: { id: true, ref: true, title: true } },
  extract: { select: { id: true, ref: true } },
} satisfies Prisma.FpFinancingRecordInclude;

export const requirementInclude = {
  country: { select: { id: true, name: true, slotLabel: true } },
  financialYear: { select: { id: true, label: true } },
  document: { select: { id: true, ref: true, title: true } },
  extract: { select: { id: true, ref: true } },
} satisfies Prisma.FpFinancingRequirementInclude;

export function requirementWhere(actor: FpActor, f: FinFilters): Prisma.FpFinancingRequirementWhereInput {
  const and: Prisma.FpFinancingRequirementWhereInput[] = [countryWhere(actor, f.country) as Prisma.FpFinancingRequirementWhereInput, statusWhere(f.status) as Prisma.FpFinancingRequirementWhereInput];
  if (f.scope && f.scope in SCOPE_LABELS) and.push({ scope: f.scope as never });
  if (f.period) and.push({ OR: [{ financialYear: { label: f.period } }, { reportingPeriod: f.period }] });
  return { AND: and };
}

/** Options for the record form: countries the actor can edit, their years, sources, agents, documents. */
export async function formOptions(actor: FpActor) {
  const countries = await prisma.fpCountry.findMany({
    where: { archived: false, ...(actor.scope.allCountries ? {} : { id: { in: actor.scope.countryIds } }) },
    orderBy: [{ sortOrder: "asc" }, { slotLabel: "asc" }],
    select: { id: true, name: true, slotLabel: true, localCurrency: true, financialYears: { orderBy: { startDate: "asc" }, select: { id: true, label: true } } },
  });
  const [sources, agents, documents] = await Promise.all([
    prisma.fpFinancingSource.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, sourceType: true } }),
    prisma.fpFinancingAgent.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.fpSourceDocument.findMany({
      where: { deletedAt: null, ...(actor.scope.allCountries ? {} : { OR: [{ countryId: null }, { countryId: { in: actor.scope.countryIds } }] }) },
      orderBy: { ref: "desc" },
      take: 500,
      select: { id: true, ref: true, title: true, countryId: true },
    }),
  ]);
  return {
    countries: countries.map((c) => ({ id: c.id, label: c.name ?? c.slotLabel, currency: c.localCurrency, years: c.financialYears })),
    sources,
    agents,
    documents: documents.map((d) => ({ id: d.id, label: `${d.ref} · ${d.title}`.slice(0, 120), countryId: d.countryId })),
  };
}
export type FormOptions = Awaited<ReturnType<typeof formOptions>>;

/** Members who created or edited a record (for the four-eyes hint in the UI; the server re-checks). */
export async function involved(entityType: string, id: string, createdById: string): Promise<Set<string>> {
  const ev = await prisma.fpValidationEvent.findMany({ where: { entityType, entityId: id, action: { in: ["CREATE", "EDIT"] } }, select: { actorId: true } });
  return new Set([createdById, ...ev.map((e) => e.actorId)]);
}

export async function historyOf(entityType: string, id: string) {
  return prisma.fpValidationEvent.findMany({
    where: { entityType, entityId: id },
    orderBy: { createdAt: "asc" },
    include: { actor: { select: { user: { select: { name: true } } } } },
  });
}
