import Link from "next/link";
import { notFound } from "next/navigation";
import { STATUS_TONE } from "@/components/fp-hub/EvidenceCard";
import FinReviewPanel from "@/components/fp-hub/FinReviewPanel";
import { Flash, PageHeader, Panel, Pill, btnSecondary, fmtDate } from "@/components/fp-hub/ui";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH, SCOPE_LABELS, STAGE_LABELS, VALIDATION_LABELS } from "@/lib/fp-hub/constants";
import { canEditStatus, formatMoney, periodOf } from "@/lib/fp-hub/financing";
import { financingInclude, historyOf, involved, requirementInclude } from "@/lib/fp-hub/financing-queries";
import { can } from "@/lib/fp-hub/permissions";
import { countryLabel } from "@/lib/fp-hub/queries";

export const metadata = { title: "Financing record" };

const ACTION_LABEL: Record<string, string> = {
  CREATE: "Recorded",
  EDIT: "Edited",
  APPROVE: "Approved",
  REJECT: "Rejected",
  FLAG: "Flagged for validation",
  REOPEN: "Reopened",
  SUPERSEDE: "Superseded",
};

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[11rem_1fr] gap-3 py-1.5 border-b border-gray-100 last:border-0 text-sm">
      <dt className="text-brand-muted">{label}</dt>
      <dd className="text-brand-navy">{children ?? <span className="text-brand-muted italic">Not stated</span>}</dd>
    </div>
  );
}

const versionInclude = { select: { id: true, ref: true, status: true } } as const;

export default async function FinancingRecordPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const r = await prisma.fpFinancingRecord.findUnique({
    where: { id },
    include: { ...financingInclude, supersedes: versionInclude, supersededBy: versionInclude, createdBy: { select: { user: { select: { name: true } } } }, reviewedBy: { select: { user: { select: { name: true } } } } },
  });
  const q = r
    ? null
    : await prisma.fpFinancingRequirement.findUnique({
        where: { id },
        include: { ...requirementInclude, supersedes: versionInclude, supersededBy: versionInclude, createdBy: { select: { user: { select: { name: true } } } }, reviewedBy: { select: { user: { select: { name: true } } } } },
      });
  const row = r ?? q;
  if (!row) notFound();
  const actor = await requireFpPage("workspace.view", row.countryId);
  const kind = r ? "record" : "requirement";
  const entityType = r ? "FpFinancingRecord" : "FpFinancingRequirement";
  const [history, people] = await Promise.all([historyOf(entityType, row.id), involved(entityType, row.id, row.createdById)]);
  const validated = row.status === "APPROVED" || row.status === "AMENDED";
  const amount = r ? `${r.originalCurrency} ${formatMoney(r.originalAmount.toString())}` : `${q!.currency} ${formatMoney(q!.amount.toString())}`;

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader
        title={`${r ? "Financing record" : "Costed requirement"} ${row.ref}`}
        back={{ href: `${FP_BASE_PATH}/financing${r ? "" : "/requirements"}`, label: "Financing database" }}
        actions={
          can(actor.role, "data.edit") ? (
            canEditStatus(row.status) ? (
              <Link href={`${FP_BASE_PATH}/financing/${row.id}/edit`} className={btnSecondary}>
                Edit
              </Link>
            ) : validated && !row.supersededBy ? (
              <Link href={`${FP_BASE_PATH}/financing/new?supersedes=${row.id}`} className={btnSecondary}>
                Correct (new version)
              </Link>
            ) : undefined
          ) : undefined
        }
      />
      <Flash ok={sp.ok} err={sp.err} />

      <Panel>
        <div className="flex flex-wrap items-baseline justify-between gap-3 mb-3">
          <p className="text-2xl font-semibold tabular-nums text-brand-navy">{amount}</p>
          <div className="flex gap-1.5">
            <Pill tone={STATUS_TONE[row.status] ?? "gray"}>{VALIDATION_LABELS[row.status]}</Pill>
            {row.version > 1 && <Pill>Version {row.version}</Pill>}
          </div>
        </div>
        {row.supersededBy && (
          <p className="text-sm mb-3">
            Replaced by{" "}
            <Link href={`${FP_BASE_PATH}/financing/${row.supersededBy.id}`} className="font-semibold underline">
              {row.supersededBy.ref}
            </Link>{" "}
            ({VALIDATION_LABELS[row.supersededBy.status]}).
          </p>
        )}
        <dl>
          <Row label="Country">{countryLabel(row.country)}</Row>
          <Row label="Period">
            {periodOf(row)}
            {row.financialYear ? " (defined financial year)" : " (as reported)"}
          </Row>
          {r && <Row label="Financing stage">{STAGE_LABELS[r.stage as keyof typeof STAGE_LABELS]}</Row>}
          <Row label="Scope">{SCOPE_LABELS[row.scope]}</Row>
          {q && <Row label="Description">{q.description}</Row>}
          {q && <Row label="Costing basis">{q.costingBasis}</Row>}
          {r && (
            <>
              <Row label="Funding source">
                {r.source.name} <span className="text-brand-muted">({r.source.sourceType.startsWith("EXTERNAL_") ? "external" : r.source.isDomestic ? "domestic public" : "other domestic"})</span>
              </Row>
              <Row label="Agent / channel">{r.agent?.name}</Row>
              <Row label="Recipient">{r.recipient}</Row>
              <Row label="Instrument">{r.instrument}</Row>
              <Row label="On budget">{r.onBudget === null ? null : r.onBudget ? "On budget" : "Off budget"}</Row>
              <Row label="Expenditure category">{r.expenditureCategory}</Row>
              <Row label="Conversion">
                {r.convertedAmount
                  ? `${r.convertedCurrency} ${formatMoney(r.convertedAmount.toString())} at ${r.exchangeRate} (${fmtDate(r.exchangeRateDate)}, ${r.exchangeRateSource})`
                  : "None. Used only in its reported currency."}
              </Row>
            </>
          )}
          <Row label="Source">
            <Link href={`${FP_BASE_PATH}/documents/${row.document.id}`} className="underline">
              {row.document.ref} · {row.document.title}
            </Link>
            <span className="block text-xs text-brand-muted">{row.locator}</span>
          </Row>
          <Row label="Evidence entry">
            {row.extract ? (
              <Link href={`${FP_BASE_PATH}/evidence/${row.extract.id}`} className="underline">
                {row.extract.ref}
              </Link>
            ) : (
              "Recorded directly from the document"
            )}
          </Row>
          {row.supersedes && (
            <Row label="Replaces">
              <Link href={`${FP_BASE_PATH}/financing/${row.supersedes.id}`} className="underline">
                {row.supersedes.ref}
              </Link>{" "}
              ({VALIDATION_LABELS[row.supersedes.status]})
            </Row>
          )}
          <Row label="Notes">{row.notes ? <span className="whitespace-pre-line">{row.notes}</span> : null}</Row>
          <Row label="Recorded by">
            {row.createdBy.user.name}, {fmtDate(row.createdAt)}
          </Row>
          {row.reviewedBy && (
            <Row label="Last decision">
              {row.reviewedBy.user.name}, {fmtDate(row.reviewedAt)}
            </Row>
          )}
        </dl>
        {can(actor.role, "data.review") && (
          <div className="mt-4">
            <FinReviewPanel kind={kind} id={row.id} status={row.status} seenAt={row.updatedAt.toISOString()} involved={people.has(actor.memberId)} />
          </div>
        )}
      </Panel>

      <Panel title="Validation history">
        <p className="text-xs text-brand-muted mb-3">This history can&rsquo;t be edited or deleted.</p>
        <ol className="space-y-3">
          {history.map((h) => (
            <li key={h.id} className="text-sm border-l-2 border-gray-200 pl-3">
              <p>
                <span className="font-semibold text-brand-navy">{ACTION_LABEL[h.action] ?? h.action}</span> by {h.actor.user.name} · {fmtDate(h.createdAt, true)}
                {h.toStatus && <span className="text-brand-muted"> → {VALIDATION_LABELS[h.toStatus]}</span>}
              </p>
              {h.reason && <p className="text-xs text-gray-700 mt-0.5">“{h.reason}”</p>}
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}
