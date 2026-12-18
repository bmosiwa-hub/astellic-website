/**
 * FP Financing Hub — read queries. Every function takes the actor's access
 * scope and only returns countries the member may see.
 */
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { countryProgress, type Measure } from "./progress";
import type { FpAccessScope } from "./permissions";

export function countryLabel(c: { name: string | null; slotLabel: string }): string {
  return c.name ? c.name : c.slotLabel;
}

/** Countries the member can see, in display order. */
export async function visibleCountries(scope: FpAccessScope, includeArchived = false) {
  return prisma.fpCountry.findMany({
    where: {
      ...(scope.allCountries ? {} : { id: { in: scope.countryIds } }),
      ...(includeArchived ? {} : { archived: false }),
    },
    orderBy: [{ sortOrder: "asc" }, { slotLabel: "asc" }],
  });
}

export interface CountrySummary {
  id: string;
  label: string;
  slotLabel: string;
  confirmed: boolean;
  isPilot: boolean;
  status: string;
  measures: Measure[];
  validatedFinancingRecords: number;
  pendingFinancingRecords: number;
}

export async function countrySummaries(scope: FpAccessScope): Promise<CountrySummary[]> {
  const countries = await visibleCountries(scope);
  const ids = countries.map((c) => c.id);
  if (ids.length === 0) return [];

  const [sections, docs, extracts, assessments, consultations, recs, reports, financing] = await Promise.all([
    prisma.fpWorkspaceSection.findMany({ where: { countryId: { in: ids } }, select: { countryId: true, status: true } }),
    prisma.fpSourceDocument.groupBy({ by: ["countryId"], where: { countryId: { in: ids }, deletedAt: null }, _count: true }),
    prisma.fpEvidenceExtract.groupBy({ by: ["countryId", "status"], where: { countryId: { in: ids } }, _count: true }),
    prisma.fpRoadmapAssessment.findMany({
      where: { countryId: { in: ids } },
      orderBy: { updatedAt: "desc" },
      select: { countryId: true, scores: { select: { rating: true } } },
    }),
    prisma.fpConsultation.groupBy({ by: ["countryId", "status"], where: { countryId: { in: ids } }, _count: true }),
    prisma.fpRecommendation.groupBy({ by: ["countryId", "status"], where: { countryId: { in: ids } }, _count: true }),
    prisma.fpReport.findMany({
      where: { countryId: { in: ids }, type: "COUNTRY_SNAPSHOT" },
      orderBy: { updatedAt: "desc" },
      select: { countryId: true, status: true },
    }),
    prisma.fpFinancingRecord.groupBy({ by: ["countryId", "status"], where: { countryId: { in: ids } }, _count: true }),
  ]);
  const criteriaTotal = await prisma.fpRoadmapCriterion.count({ where: { active: true } });

  return countries.map((c) => {
    const ex = extracts.filter((e) => e.countryId === c.id);
    const n = (statuses: string[]) => ex.filter((e) => statuses.includes(e.status)).reduce((a, e) => a + e._count, 0);
    const latest = assessments.find((a) => a.countryId === c.id);
    const cons = consultations.filter((x) => x.countryId === c.id);
    const rc = recs.filter((x) => x.countryId === c.id);
    const fin = financing.filter((x) => x.countryId === c.id);
    return {
      id: c.id,
      label: countryLabel(c),
      slotLabel: c.slotLabel,
      confirmed: c.confirmed,
      isPilot: c.isPilot,
      status: c.status,
      validatedFinancingRecords: fin.filter((x) => x.status === "APPROVED" || x.status === "AMENDED").reduce((a, x) => a + x._count, 0),
      pendingFinancingRecords: fin.filter((x) => x.status === "PENDING_REVIEW" || x.status === "REQUIRES_VALIDATION").reduce((a, x) => a + x._count, 0),
      measures: countryProgress({
        sectionStatuses: sections.filter((s) => s.countryId === c.id).map((s) => s.status),
        documents: docs.find((d) => d.countryId === c.id)?._count ?? 0,
        extracts: {
          pending: n(["PENDING_REVIEW"]),
          validated: n(["APPROVED", "AMENDED"]),
          rejected: n(["REJECTED"]),
          flagged: n(["REQUIRES_VALIDATION"]),
        },
        roadmap: latest
          ? { assessed: latest.scores.filter((s) => s.rating !== null).length, total: criteriaTotal }
          : null,
        consultations: {
          held: cons.filter((x) => x.status !== "PLANNED").reduce((a, x) => a + x._count, 0),
          total: cons.reduce((a, x) => a + x._count, 0),
        },
        recommendations: {
          total: rc.filter((x) => x.status !== "DROPPED").reduce((a, x) => a + x._count, 0),
          validated: rc.filter((x) => ["VALIDATED", "SHARED_WITH_STAKEHOLDERS", "ADOPTED"].includes(x.status)).reduce((a, x) => a + x._count, 0),
        },
        latestReportStatus: reports.find((r) => r.countryId === c.id)?.status ?? null,
      }),
    };
  });
}
