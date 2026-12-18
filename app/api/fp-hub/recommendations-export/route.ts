import { NextRequest, NextResponse } from "next/server";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { fpAudit, getFpActor } from "@/lib/fp-hub/auth";
import { RECOMMENDATION_AREAS } from "@/lib/fp-hub/constants";
import { toCsv } from "@/lib/fp-hub/csv";
import { can, canAccessCountry, countryFilter } from "@/lib/fp-hub/permissions";
import { countryLabel } from "@/lib/fp-hub/queries";
import { LEVEL_LABELS, REC_STATUS_LABELS, TIMEFRAME_LABELS } from "@/lib/fp-hub/recommendations";

export const dynamic = "force-dynamic";

/** CSV of the recommendations register with linked evidence refs. Audited. */
export async function GET(req: NextRequest) {
  const actor = await getFpActor();
  if (!actor) return new NextResponse("Unauthorised", { status: 401 });
  if (!can(actor.role, "report.export")) return new NextResponse("Your role can't export data.", { status: 403 });
  const sp = req.nextUrl.searchParams;
  const country = sp.get("country");
  const where = {
    ...(country && canAccessCountry(actor.scope, country) ? { countryId: country } : countryFilter(actor.scope)),
    ...(sp.get("area") && sp.get("area")! in RECOMMENDATION_AREAS ? { area: sp.get("area") as never } : {}),
    ...(sp.get("status") && sp.get("status")! in REC_STATUS_LABELS ? { status: sp.get("status") as never } : {}),
    ...(sp.get("priority") && sp.get("priority")! in LEVEL_LABELS ? { priority: sp.get("priority") as never } : {}),
  };
  const rows = await prisma.fpRecommendation.findMany({ where, include: { country: true, owner: { select: { user: { select: { name: true } } } } }, orderBy: [{ country: { sortOrder: "asc" } }, { ref: "asc" }] });
  const links = await prisma.fpEvidenceLink.findMany({ where: { entityType: "RECOMMENDATION", entityId: { in: rows.map((r) => r.id) } }, include: { extract: { select: { ref: true } } } });
  const lv = (v: string | null) => (v ? LEVEL_LABELS[v] : "");
  const head = ["Ref", "Country", "Area", "Problem", "Recommended action", "Rationale", "Responsible institution", "Supporting institutions", "Financing implications", "Advocacy entry point", "Political feasibility", "Technical feasibility", "Financial realism", "Equity implications", "Timeframe", "Risks", "Indicator of success", "Priority", "Status", "Owner", "Evidence"];
  const data = rows.map((r) => [
    r.ref, countryLabel(r.country), RECOMMENDATION_AREAS[r.area], r.problem, r.action, r.rationale, r.responsibleInstitution, r.supportingInstitutions, r.financingImplications, r.advocacyEntryPoint,
    lv(r.politicalFeasibility), lv(r.technicalFeasibility), lv(r.financialRealism), r.equityImplications, r.timeframe ? TIMEFRAME_LABELS[r.timeframe] : "", r.risks, r.successIndicator, lv(r.priority),
    REC_STATUS_LABELS[r.status], r.owner?.user.name, links.filter((l) => l.entityId === r.id).map((l) => l.extract.ref).join("; "),
  ]);
  await fpAudit(actor, { action: "EXPORT", entityType: "FpRecommendation", detail: `Recommendations CSV: ${rows.length} rows` });
  return new NextResponse(toCsv(head, data), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="fp-hub-recommendations-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "private, no-store" },
  });
}
