import Link from "next/link";
import { notFound } from "next/navigation";
import ActionForm from "@/components/fp-hub/ActionForm";
import EvidenceLinks from "@/components/fp-hub/EvidenceLinks";
import { Flash, PageHeader, Panel, Pill, btnSecondary, fmtDate, textareaCls } from "@/components/fp-hub/ui";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH, RECOMMENDATION_AREAS } from "@/lib/fp-hub/constants";
import { isValidated, linksFor } from "@/lib/fp-hub/link-queries";
import { can } from "@/lib/fp-hub/permissions";
import { countryLabel } from "@/lib/fp-hub/queries";
import { moveRecommendation } from "@/lib/fp-hub/recommendation-actions";
import { LEVEL_LABELS, REC_STATUS_LABELS, recEditable, TIMEFRAME_LABELS } from "@/lib/fp-hub/recommendations";

export const metadata = { title: "Recommendation" };

const ACTION_LABEL: Record<string, string> = { CREATE: "Created", EDIT: "Edited", SUBMIT: "Sent for review", RETURN: "Returned to draft", VALIDATE: "Validated", SHARE: "Shared with stakeholders", ADOPT: "Adopted", DROP: "Dropped", REOPEN: "Reopened" };

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[12rem_1fr] gap-3 py-1.5 border-b border-gray-100 last:border-0 text-sm">
      <dt className="text-brand-muted">{label}</dt>
      <dd className="text-brand-navy whitespace-pre-line">{children ?? <span className="text-brand-muted italic">Not stated</span>}</dd>
    </div>
  );
}

export default async function RecommendationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const r = await prisma.fpRecommendation.findUnique({ where: { id }, include: { country: true, owner: { select: { user: { select: { name: true } } } } } });
  if (!r) notFound();
  const actor = await requireFpPage("workspace.view", r.countryId);
  const [links, history] = await Promise.all([
    linksFor("RECOMMENDATION", [id]),
    prisma.fpValidationEvent.findMany({ where: { entityType: "FpRecommendation", entityId: id }, orderBy: { createdAt: "asc" }, include: { actor: { select: { user: { select: { name: true } } } } } }),
  ]);
  const involved = history.some((h) => (h.action === "CREATE" || h.action === "EDIT") && h.actorId === actor.memberId);
  const editable = recEditable(r.status);
  const canEdit = editable && can(actor.role, "data.edit");
  const canReview = can(actor.role, "data.review");
  const validLinks = links.filter((l) => isValidated(l.extract.status)).length;
  const lv = (v: string | null) => (v ? LEVEL_LABELS[v] : null);

  const move = (m: string, label: string, reason?: string, tone = "bg-brand-navy") => (
    <ActionForm key={m} action={moveRecommendation} submit={label} submitClass={`h-9 px-4 rounded text-white text-sm font-semibold disabled:opacity-50 ${tone}`} className="space-y-1">
      <input type="hidden" name="id" value={r.id} />
      <input type="hidden" name="move" value={m} />
      {reason && <textarea name="reason" required rows={2} maxLength={2000} placeholder={reason} className={`${textareaCls} w-72`} />}
    </ActionForm>
  );

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader
        title={`Recommendation ${r.ref}`}
        description={`${countryLabel(r.country)} · ${RECOMMENDATION_AREAS[r.area]}`}
        back={{ href: `${FP_BASE_PATH}/recommendations`, label: "Recommendations" }}
        actions={
          <div className="flex items-center gap-2">
            <Pill tone={r.status === "VALIDATED" || r.status === "ADOPTED" ? "green" : r.status === "UNDER_REVIEW" ? "amber" : "gray"}>{REC_STATUS_LABELS[r.status]}</Pill>
            {canEdit && (
              <Link href={`${FP_BASE_PATH}/recommendations/${id}/edit`} className={btnSecondary}>
                Edit
              </Link>
            )}
          </div>
        }
      />
      <Flash ok={sp.ok} err={sp.err} />
      <Panel>
        <dl>
          <Row label="Problem identified">{r.problem}</Row>
          <Row label="Recommended action">{r.action}</Row>
          <Row label="Rationale">{r.rationale}</Row>
          <Row label="Responsible institution">{r.responsibleInstitution}</Row>
          <Row label="Supporting institutions">{r.supportingInstitutions}</Row>
          <Row label="Financing implications">{r.financingImplications}</Row>
          <Row label="Advocacy entry point">{r.advocacyEntryPoint}</Row>
          <Row label="Political feasibility">{lv(r.politicalFeasibility)}</Row>
          <Row label="Technical feasibility">{lv(r.technicalFeasibility)}</Row>
          <Row label="Financial realism">{lv(r.financialRealism)}</Row>
          <Row label="Equity implications">{r.equityImplications}</Row>
          <Row label="Timeframe">{r.timeframe ? TIMEFRAME_LABELS[r.timeframe] : null}</Row>
          <Row label="Risks">{r.risks}</Row>
          <Row label="Indicator of success">{r.successIndicator}</Row>
          <Row label="Priority">{lv(r.priority)}</Row>
          <Row label="Owner in the team">{r.owner?.user.name}</Row>
        </dl>
      </Panel>

      <Panel title="Evidence">
        <EvidenceLinks entityType="RECOMMENDATION" entityId={id} links={links} canEdit={canEdit} />
        {validLinks === 0 && <p className="text-xs text-amber-900 mt-2">No validated evidence linked yet. It is needed before validation.</p>}
      </Panel>

      <Panel title="Workflow">
        <div className="flex flex-wrap gap-4 items-start">
          {r.status === "DRAFT" && can(actor.role, "data.edit") && move("SUBMIT", "Send for review")}
          {r.status === "UNDER_REVIEW" && canReview && !involved && move("VALIDATE", "Validate", undefined, "bg-green-700")}
          {r.status === "UNDER_REVIEW" && canReview && move("RETURN", "Return to draft", "What needs changing?")}
          {r.status === "VALIDATED" && canReview && move("SHARE", "Mark as shared with stakeholders")}
          {(r.status === "VALIDATED" || r.status === "SHARED_WITH_STAKEHOLDERS") && canReview && move("ADOPT", "Mark as adopted", "Who adopted it, and where is that recorded?", "bg-green-700")}
          {!editable && r.status !== "DROPPED" && canReview && move("REOPEN", "Reopen for editing", "Why reopen it?")}
          {r.status !== "DROPPED" && canReview && move("DROP", "Drop", "Why drop it?", "bg-gray-600")}
          {r.status === "DROPPED" && canReview && move("REOPEN", "Reopen", "Why reopen it?")}
        </div>
        {r.status === "UNDER_REVIEW" && involved && <p className="text-xs text-brand-muted mt-2">You wrote or edited this, so another reviewer must validate it.</p>}
      </Panel>

      <Panel title="History">
        <p className="text-xs text-brand-muted mb-3">This history can&rsquo;t be edited or deleted.</p>
        <ol className="space-y-2">
          {history.map((h) => (
            <li key={h.id} className="text-sm border-l-2 border-gray-200 pl-3">
              <span className="font-semibold text-brand-navy">{ACTION_LABEL[h.action] ?? h.action}</span> by {h.actor.user.name} · {fmtDate(h.createdAt, true)}
              {h.reason && <p className="text-xs text-gray-700">“{h.reason}”</p>}
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}
