import { notFound } from "next/navigation";
import ActionForm from "@/components/fp-hub/ActionForm";
import EvidenceLinks from "@/components/fp-hub/EvidenceLinks";
import StakeholderFields from "@/components/fp-hub/StakeholderFields";
import { Flash, PageHeader, Panel, Pill, fmtDate } from "@/components/fp-hub/ui";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH } from "@/lib/fp-hub/constants";
import { linksFor } from "@/lib/fp-hub/link-queries";
import { can } from "@/lib/fp-hub/permissions";
import { countryLabel } from "@/lib/fp-hub/queries";
import { saveStakeholder } from "@/lib/fp-hub/stakeholder-actions";
import { BASIS_LABELS, canSeeConfidential, CATEGORY_LABELS, POSITION_LABELS, quadrant, QUADRANT_LABELS } from "@/lib/fp-hub/stakeholders";

export const metadata = { title: "Stakeholder" };

export default async function StakeholderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const s = await prisma.fpStakeholder.findUnique({ where: { id }, include: { country: true } });
  if (!s) notFound();
  const actor = await requireFpPage("workspace.view", s.countryId);
  if (s.confidential && !canSeeConfidential(actor.role)) notFound();
  const [links, history] = await Promise.all([
    linksFor("STAKEHOLDER", [id]),
    prisma.fpValidationEvent.findMany({ where: { entityType: "FpStakeholder", entityId: id }, orderBy: { createdAt: "asc" }, include: { actor: { select: { user: { select: { name: true } } } } } }),
  ]);
  const canEdit = can(actor.role, "data.edit");
  const q = quadrant(s.influence, s.interest);

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader
        title={s.name}
        description={`${countryLabel(s.country)} · ${CATEGORY_LABELS[s.category]}${s.institution ? ` · ${s.institution}` : ""}`}
        back={{ href: `${FP_BASE_PATH}/stakeholders?country=${s.countryId}`, label: "Stakeholders" }}
        actions={s.confidential ? <Pill tone="red">Confidential</Pill> : undefined}
      />
      <Flash ok={sp.ok} err={sp.err} />
      <Panel>
        <div className="flex flex-wrap gap-8 text-sm">
          <p>
            <span className="text-brand-muted">Influence</span> <span className="font-semibold">{s.influence ?? "Not assessed"}</span>
          </p>
          <p>
            <span className="text-brand-muted">Interest</span> <span className="font-semibold">{s.interest ?? "Not assessed"}</span>
          </p>
          <p>
            <span className="text-brand-muted">Quadrant</span> <span className="font-semibold">{q ? QUADRANT_LABELS[q] : "—"}</span>
          </p>
          <p>
            <span className="text-brand-muted">Position</span> <span className="font-semibold">{POSITION_LABELS[s.position ?? "UNKNOWN"]}</span>{" "}
            <span className={s.positionBasis === "DOCUMENTED" ? "text-green-800" : "text-amber-800"}>({BASIS_LABELS[s.positionBasis].toLowerCase()})</span>
          </p>
        </div>
      </Panel>
      <Panel title="Evidence">
        <EvidenceLinks entityType="STAKEHOLDER" entityId={id} links={links} canEdit={canEdit} />
      </Panel>
      <Panel title={canEdit ? "Details" : "Details (read only)"}>
        {canEdit ? (
          <ActionForm action={saveStakeholder} submit="Save">
            <StakeholderFields v={{ ...s, country: null, createdAt: null, updatedAt: null }} />
          </ActionForm>
        ) : (
          <dl className="space-y-1.5 text-sm">
            {(
              [
                ["Mandate", s.mandate],
                ["Decision-making authority", s.decisionAuthority],
                ["Incentives", s.incentives],
                ["Barriers", s.barriers],
                ["Opportunities", s.opportunities],
                ["Relevance for advocacy", s.advocacyRelevance],
                ["Engagement strategy", s.engagementStrategy],
              ] as const
            ).map(([l, v]) => (
              <div key={l}>
                <dt className="text-brand-muted text-xs">{l}</dt>
                <dd className="whitespace-pre-line">{v ?? <span className="italic text-brand-muted">Not recorded</span>}</dd>
              </div>
            ))}
          </dl>
        )}
      </Panel>
      <Panel title="History">
        <ol className="space-y-2">
          {history.map((h) => (
            <li key={h.id} className="text-sm border-l-2 border-gray-200 pl-3">
              <span className="font-semibold text-brand-navy">{h.action === "CREATE" ? "Added" : "Edited"}</span> by {h.actor.user.name} · {fmtDate(h.createdAt, true)}
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}
