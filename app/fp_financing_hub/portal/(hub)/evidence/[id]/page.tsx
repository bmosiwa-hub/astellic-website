import { notFound } from "next/navigation";
import EvidenceCard from "@/components/fp-hub/EvidenceCard";
import ReviewPanel from "@/components/fp-hub/ReviewPanel";
import { Flash, PageHeader, Panel, fmtDate } from "@/components/fp-hub/ui";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { requireFpPage } from "@/lib/fp-hub/auth";
import Link from "next/link";
import { FIGURE_KINDS, FP_BASE_PATH, VALIDATION_LABELS } from "@/lib/fp-hub/constants";
import { valueLine } from "@/lib/fp-hub/evidence-queries";
import { can } from "@/lib/fp-hub/permissions";

export const metadata = { title: "Evidence entry" };

const ACTION_LABEL: Record<string, string> = {
  CREATE: "Recorded",
  APPROVE: "Approved",
  AMEND: "Approved with correction",
  REJECT: "Rejected",
  FLAG: "Flagged for validation",
  REOPEN: "Reopened",
};

export default async function EvidenceEntryPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const e = await prisma.fpEvidenceExtract.findUnique({
    where: { id },
    include: {
      document: { select: { id: true, ref: true, title: true } },
      country: { select: { name: true, slotLabel: true } },
      reviewer: { select: { user: { select: { name: true } } } },
    },
  });
  if (!e) notFound();
  const actor = await requireFpPage("workspace.view", e.countryId);
  const [linked, linkedReq] = await Promise.all([
    prisma.fpFinancingRecord.findMany({ where: { extractId: id }, select: { id: true, ref: true, status: true }, orderBy: { ref: "asc" } }),
    prisma.fpFinancingRequirement.findMany({ where: { extractId: id }, select: { id: true, ref: true, status: true }, orderBy: { ref: "asc" } }),
  ]);
  const usedIn = [...linked, ...linkedReq];
  const canRecord = FIGURE_KINDS.includes(e.kind) && (e.status === "APPROVED" || e.status === "AMENDED") && can(actor.role, "data.edit");
  const history = await prisma.fpValidationEvent.findMany({
    where: { entityType: "FpEvidenceExtract", entityId: id },
    orderBy: { createdAt: "asc" },
    include: { actor: { select: { user: { select: { name: true } } } } },
  });

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader title={`Evidence ${e.ref}`} back={{ href: `${FP_BASE_PATH}/evidence`, label: "Evidence register" }} />
      <Flash ok={sp.ok} err={sp.err} />
      <EvidenceCard e={e}>
        {e.reviewer && (
          <p className="text-xs text-brand-muted">
            Last decision by {e.reviewer.user.name}, {fmtDate(e.reviewedAt)}
          </p>
        )}
        {can(actor.role, "data.review") && (
          <ReviewPanel
            id={e.id}
            kind={e.kind}
            status={e.status}
            seenAt={e.updatedAt.toISOString()}
            value={((e.currentValue ?? e.originalValue) as Record<string, string | null>) ?? {}}
            ownEntry={e.origin !== "AI_EXTRACTED" && e.createdById === actor.memberId}
            back={`${FP_BASE_PATH}/evidence/${e.id}`}
          />
        )}
        {(usedIn.length > 0 || canRecord) && (
          <div className="flex flex-wrap items-center gap-3 text-sm border-t border-gray-100 pt-3">
            {usedIn.length > 0 && (
              <p>
                Financing database:{" "}
                {usedIn.map((r, i) => (
                  <span key={r.id}>
                    {i > 0 && ", "}
                    <Link href={`${FP_BASE_PATH}/financing/${r.id}`} className="font-semibold underline">
                      {r.ref}
                    </Link>{" "}
                    <span className="text-brand-muted">({VALIDATION_LABELS[r.status]})</span>
                  </span>
                ))}
              </p>
            )}
            {canRecord && usedIn.length === 0 && (
              <Link href={`${FP_BASE_PATH}/financing/new?extract=${e.id}`} className="h-9 inline-flex items-center px-3.5 rounded bg-brand-navy text-white font-semibold">
                Add to financing database
              </Link>
            )}
          </div>
        )}
      </EvidenceCard>

      <Panel title="Validation history">
        <p className="text-xs text-brand-muted mb-3">This history can&rsquo;t be edited or deleted.</p>
        <ol className="space-y-3">
          {history.map((h) => {
            const after = valueLine((h.after ?? {}) as Record<string, unknown>);
            return (
              <li key={h.id} className="text-sm border-l-2 border-gray-200 pl-3">
                <p>
                  <span className="font-semibold text-brand-navy">{ACTION_LABEL[h.action] ?? h.action}</span> by {h.actor.user.name} · {fmtDate(h.createdAt)}
                  {h.toStatus && <span className="text-brand-muted"> → {VALIDATION_LABELS[h.toStatus]}</span>}
                </p>
                {h.reason && <p className="text-xs text-gray-700 mt-0.5">“{h.reason}”</p>}
                {h.action === "AMEND" && after && <p className="text-xs text-brand-muted mt-0.5">Corrected to: {after}</p>}
              </li>
            );
          })}
        </ol>
      </Panel>
    </div>
  );
}
