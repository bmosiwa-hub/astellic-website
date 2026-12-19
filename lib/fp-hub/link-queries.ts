/** Evidence linked to roadmap scores, recommendations and stakeholders (server only). */
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { FP_BASE_PATH } from "@/lib/fp-hub/constants";

export type LinkEntity = "ROADMAP_SCORE" | "RECOMMENDATION" | "STAKEHOLDER";

export async function linksFor(entityType: LinkEntity, ids: string[]) {
  if (!ids.length) return [];
  return prisma.fpEvidenceLink.findMany({
    where: { entityType, entityId: { in: ids } },
    orderBy: { createdAt: "asc" },
    include: {
      extract: {
        select: { id: true, ref: true, status: true, summary: true, quote: true, locator: true, document: { select: { id: true, ref: true, title: true } } },
      },
    },
  });
}
export type LinkRow = Awaited<ReturnType<typeof linksFor>>[number];

export const isValidated = (s: string) => s === "APPROVED" || s === "AMENDED";

export async function validatedCount(entityType: LinkEntity, id: string): Promise<number> {
  return prisma.fpEvidenceLink.count({ where: { entityType, entityId: id, extract: { status: { in: ["APPROVED", "AMENDED"] } } } });
}

/** Country, editability and page of a linkable entity. */
export async function linkTarget(entityType: LinkEntity, id: string): Promise<{ countryId: string; editable: boolean; back: string; label: string } | null> {
  const base = FP_BASE_PATH;
  if (entityType === "ROADMAP_SCORE") {
    const s = await prisma.fpRoadmapScore.findUnique({ where: { id }, include: { assessment: { select: { id: true, countryId: true, status: true } }, criterion: { select: { code: true } } } });
    return s && { countryId: s.assessment.countryId, editable: s.assessment.status === "DRAFT", back: `${base}/roadmap/${s.assessment.id}#${s.criterion.code}`, label: s.criterion.code };
  }
  if (entityType === "RECOMMENDATION") {
    const r = await prisma.fpRecommendation.findUnique({ where: { id }, select: { countryId: true, status: true, ref: true } });
    return r && { countryId: r.countryId, editable: r.status === "DRAFT" || r.status === "UNDER_REVIEW", back: `${base}/recommendations/${id}`, label: r.ref };
  }
  const s = await prisma.fpStakeholder.findUnique({ where: { id }, select: { countryId: true, name: true } });
  return s && { countryId: s.countryId, editable: true, back: `${base}/stakeholders/${id}`, label: s.name };
}
