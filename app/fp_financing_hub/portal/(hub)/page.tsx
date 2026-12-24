import Link from "next/link";
import { Flash, Notice, PageHeader, Pill, ProgressRow, Stat } from "@/components/fp-hub/ui";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH } from "@/lib/fp-hub/constants";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { VETTED_WHERE } from "@/lib/fp-hub/insight-engine";
import { countrySummaries } from "@/lib/fp-hub/queries";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const actor = await requireFpPage();
  const sp = await searchParams;
  const countries = await countrySummaries(actor.scope);

  const [found, uploaded, vetted, drafts, published, snapDrafts, snapPublished] = await Promise.all([
    prisma.fpCandidate.count({ where: { status: "PENDING" } }),
    prisma.fpSourceDocument.count({ where: { vettedAt: null, deletedAt: null } }),
    prisma.fpSourceDocument.count({ where: VETTED_WHERE }),
    prisma.fpInsight.count({ where: { status: "DRAFT" } }),
    prisma.fpInsight.count({ where: { status: "PUBLISHED" } }),
    prisma.fpSnapshot.count({ where: { status: "DRAFT" } }),
    prisma.fpSnapshot.count({ where: { status: "PUBLISHED" } }),
  ]);
  const steps = [
    { label: "Vet evidence", value: found + uploaded, note: `${found} found online, ${uploaded} uploaded, waiting for you`, href: `${FP_BASE_PATH}/discovery` },
    { label: "Vetted evidence", value: vetted, note: "documents the hub can analyse", href: `${FP_BASE_PATH}/documents` },
    { label: "Evidence summaries", value: drafts, note: `drafts to check; ${published} published`, href: `${FP_BASE_PATH}/summaries` },
    { label: "Insights", value: snapDrafts, note: `draft snapshots to check; ${snapPublished} published`, href: `${FP_BASE_PATH}/insights` },
  ];

  const sum = (key: string, f: "done" | "total") =>
    countries.reduce((a, c) => a + (c.measures.find((m) => m.key === key)?.[f] ?? 0), 0);
  const confirmed = countries.filter((c) => c.confirmed).length;
  const sectionsDone = sum("diagnostic", "done");
  const sectionsTotal = sum("diagnostic", "total");
  const validated = countries.reduce((a, c) => a + c.validatedFinancingRecords, 0);

  return (
    <div className="space-y-8">
      <PageHeader
        title="FP financing intelligence"
        description="The hub searches the web and takes your uploads, you vet the evidence, and it is analysed into evidence summaries and insights for policymakers."
      />
      <Flash ok={sp.ok} err={sp.err} />

      <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map((s, n) => (
          <li key={s.label}>
            <Link href={s.href} className="block h-full rounded-lg border border-gray-200 bg-white p-4 hover:border-brand-navy">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-teal">
                {n + 1}. {s.label}
              </p>
              <p className="mt-1 text-2xl font-bold text-brand-navy">{s.value}</p>
              <p className="text-xs text-brand-muted">{s.note}</p>
            </Link>
          </li>
        ))}
      </ol>

      <h2 className="border-t border-gray-200 pt-6 text-lg font-bold text-brand-navy">Country assessments</h2>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Stat label={`Workspaces (${confirmed} confirmed)`} value={countries.length} />
        <Stat label="Diagnostic sections drafted" value={`${sectionsDone} / ${sectionsTotal}`} />
        <Stat label="Source documents" value={sum("evidence", "done")} />
        <Stat label="Extracts awaiting review" value={sum("validation", "total") - sum("validation", "done")} tone="alert" />
        <Stat label="Validated financing records" value={validated} />
      </div>

      {validated === 0 && (
        <Notice tone="info">
          No financing indicators are shown yet: no financing records have been validated. Indicators such as budget execution and domestic financing share will
          appear here, per country, with their denominators and sources, once records are approved.
        </Notice>
      )}

      {countries.length === 0 ? (
        <Notice tone="warn">You have not been given access to any country workspace. Ask an administrator.</Notice>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {countries.map((c) => (
            <Link
              key={c.id}
              href={`${FP_BASE_PATH}/countries/${c.id}`}
              className="block bg-white border border-gray-200 rounded-lg p-5 hover:border-brand-navy transition-colors"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.16em] text-brand-muted">{c.slotLabel}</p>
                  <p className="text-lg font-bold text-brand-navy">{c.confirmed ? c.label : "Country not yet confirmed"}</p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  {c.isPilot && <Pill tone="navy">Pilot</Pill>}
                  {!c.confirmed && <Pill tone="amber">Unconfirmed</Pill>}
                </div>
              </div>
              <div className="mt-4 space-y-3">
                {c.measures.map((m) => (
                  <ProgressRow key={m.key} label={m.label} pct={m.pct} detail={m.detail} />
                ))}
              </div>
              <p className="mt-4 pt-3 border-t border-gray-100 text-xs text-brand-muted">
                Financing data:{" "}
                {c.validatedFinancingRecords === 0 && c.pendingFinancingRecords === 0
                  ? "Data not available"
                  : `${c.validatedFinancingRecords} validated record(s), ${c.pendingFinancingRecords} pending validation`}
              </p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
