import Link from "next/link";
import { STATUS_TONE } from "@/components/fp-hub/EvidenceCard";
import { Flash, PageHeader, Pill, Table, btnPrimary, btnSecondary, inputCls } from "@/components/fp-hub/ui";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH, SCOPE_LABELS, STAGE_LABELS, VALIDATION_LABELS } from "@/lib/fp-hub/constants";
import { formatMoney, periodOf } from "@/lib/fp-hub/financing";
import { finFilters, financingInclude, financingWhere } from "@/lib/fp-hub/financing-queries";
import { can } from "@/lib/fp-hub/permissions";
import { countryLabel, visibleCountries } from "@/lib/fp-hub/queries";
import { STATUS_OPTIONS, Select, Tabs } from "./FinFilters";

export const metadata = { title: "Financing database" };
const PAGE = 50;

export default async function FinancingPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireFpPage("workspace.view");
  const sp = await searchParams;
  const f = finFilters(sp);
  const page = Math.max(1, Number(sp.page) || 1);
  const where = financingWhere(actor, f);
  const [rows, total, countries, sources] = await Promise.all([
    prisma.fpFinancingRecord.findMany({
      where,
      include: financingInclude,
      orderBy: [{ country: { sortOrder: "asc" } }, { financialYear: { startDate: "asc" } }, { reportingPeriod: "asc" }, { stage: "asc" }, { ref: "asc" }],
      skip: (page - 1) * PAGE,
      take: PAGE,
    }),
    prisma.fpFinancingRecord.count({ where }),
    visibleCountries(actor.scope),
    prisma.fpFinancingSource.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]);
  const pageHref = (p: number) => {
    const q = new URLSearchParams(qs);
    q.set("page", String(p));
    return `?${q}`;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financing database"
        description="Each record is one amount at one financing stage, in the currency the source reports, with its document and exact location. Only validated records are used in analytics."
        actions={
          <div className="flex gap-2">
            {can(actor.role, "report.export") && (
              <a href={`/api/fp-hub/financing-export?${qs}`} className={btnSecondary}>
                Export CSV
              </a>
            )}
            {can(actor.role, "data.edit") && (
              <Link href={`${FP_BASE_PATH}/financing/new${f.country ? `?country=${f.country}` : ""}`} className={btnPrimary}>
                Record a figure
              </Link>
            )}
          </div>
        }
      />
      <Flash ok={sp.ok} err={sp.err} />
      <Tabs active="records" />

      <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-8 items-end bg-white border border-gray-200 rounded-lg p-4">
        <label className="lg:col-span-2">
          <span className="block text-xs font-semibold text-brand-navy mb-1">Search</span>
          <input name="q" defaultValue={f.q} placeholder="FIN ref, recipient, category, notes" className={inputCls} />
        </label>
        <Select name="country" value={f.country} label="Country" options={countries.map((c) => [c.id, countryLabel(c)])} />
        <Select name="stage" value={f.stage} label="Stage" options={Object.entries(STAGE_LABELS)} />
        <Select name="scope" value={f.scope} label="Scope" options={Object.entries(SCOPE_LABELS)} />
        <Select name="source" value={f.source} label="Funding source" options={sources.map((s) => [s.id, s.name])} />
        <Select name="status" value={f.status} label="Status" options={STATUS_OPTIONS} all={null} />
        <button className={btnSecondary}>Filter</button>
      </form>

      <p className="text-xs text-brand-muted">
        {total} record{total === 1 ? "" : "s"}. Amounts are shown as reported; different currencies, stages and scopes are never added together here.
      </p>
      <Table
        head={["Ref", "Country", "Period", "Stage", "Scope", "Source", "Amount as reported", "Status", "Source document"]}
        empty={
          rows.length === 0 ? (
            <p className="px-4 py-6 text-sm text-brand-muted">
              No financing records match. Figures are recorded from validated evidence entries or directly from a source document, then reviewed.
            </p>
          ) : undefined
        }
      >
        {rows.map((r) => (
          <tr key={r.id} className="align-top">
            <td className="px-4 py-2.5 whitespace-nowrap">
              <Link href={`${FP_BASE_PATH}/financing/${r.id}`} className="font-semibold text-brand-navy hover:underline">
                {r.ref}
              </Link>
              {r.version > 1 && <span className="block text-[11px] text-brand-muted">v{r.version}</span>}
            </td>
            <td className="px-4 py-2.5">{countryLabel(r.country)}</td>
            <td className="px-4 py-2.5 whitespace-nowrap">{periodOf(r)}</td>
            <td className="px-4 py-2.5">{STAGE_LABELS[r.stage as keyof typeof STAGE_LABELS]}</td>
            <td className="px-4 py-2.5">{SCOPE_LABELS[r.scope]}</td>
            <td className="px-4 py-2.5">
              {r.source.name}
              {r.agent && <span className="block text-[11px] text-brand-muted">via {r.agent.name}</span>}
            </td>
            <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">
              {r.originalCurrency} {formatMoney(r.originalAmount.toString())}
              {r.convertedAmount && (
                <span className="block text-[11px] text-brand-muted">
                  ≈ {r.convertedCurrency} {formatMoney(r.convertedAmount.toString())}
                </span>
              )}
            </td>
            <td className="px-4 py-2.5">
              <Pill tone={STATUS_TONE[r.status] ?? "gray"}>{VALIDATION_LABELS[r.status]}</Pill>
            </td>
            <td className="px-4 py-2.5 text-xs">
              <Link href={`${FP_BASE_PATH}/documents/${r.document.id}`} className="hover:underline">
                {r.document.ref}
              </Link>
              <span className="block text-brand-muted">{r.locator}</span>
            </td>
          </tr>
        ))}
      </Table>
      {total > PAGE && (
        <div className="flex gap-3 text-sm">
          {page > 1 && <Link href={pageHref(page - 1)}>← Previous</Link>}
          <span className="text-brand-muted">
            Page {page} of {Math.ceil(total / PAGE)}
          </span>
          {page * PAGE < total && <Link href={pageHref(page + 1)}>Next →</Link>}
        </div>
      )}
    </div>
  );
}
