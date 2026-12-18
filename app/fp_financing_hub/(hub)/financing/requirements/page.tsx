import Link from "next/link";
import { STATUS_TONE } from "@/components/fp-hub/EvidenceCard";
import { PageHeader, Pill, Table, btnPrimary, btnSecondary } from "@/components/fp-hub/ui";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH, SCOPE_LABELS, VALIDATION_LABELS } from "@/lib/fp-hub/constants";
import { formatMoney, periodOf } from "@/lib/fp-hub/financing";
import { finFilters, requirementInclude, requirementWhere } from "@/lib/fp-hub/financing-queries";
import { can } from "@/lib/fp-hub/permissions";
import { countryLabel, visibleCountries } from "@/lib/fp-hub/queries";
import { STATUS_OPTIONS, Select, Tabs } from "../FinFilters";

export const metadata = { title: "Costed requirements" };

export default async function RequirementsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireFpPage("workspace.view");
  const f = finFilters(await searchParams);
  const [rows, countries] = await Promise.all([
    prisma.fpFinancingRequirement.findMany({
      where: requirementWhere(actor, f),
      include: requirementInclude,
      orderBy: [{ country: { sortOrder: "asc" } }, { financialYear: { startDate: "asc" } }, { reportingPeriod: "asc" }, { ref: "asc" }],
      take: 500,
    }),
    visibleCountries(actor.scope),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financing database"
        description="Costed requirements (e.g. from a costed implementation plan) are the baseline for financing-gap calculations. Each cites its document, location and costing basis."
        actions={
          can(actor.role, "data.edit") ? (
            <Link href={`${FP_BASE_PATH}/financing/new?type=requirement${f.country ? `&country=${f.country}` : ""}`} className={btnPrimary}>
              Record a requirement
            </Link>
          ) : undefined
        }
      />
      <Tabs active="requirements" />
      <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end bg-white border border-gray-200 rounded-lg p-4">
        <Select name="country" value={f.country} label="Country" options={countries.map((c) => [c.id, countryLabel(c)])} />
        <Select name="scope" value={f.scope} label="Scope" options={Object.entries(SCOPE_LABELS)} />
        <Select name="status" value={f.status} label="Status" options={STATUS_OPTIONS} all={null} />
        <button className={btnSecondary}>Filter</button>
      </form>
      <Table
        head={["Ref", "Country", "Period", "Scope", "Description", "Amount as reported", "Status", "Source document"]}
        empty={rows.length === 0 ? <p className="px-4 py-6 text-sm text-brand-muted">No costed requirements recorded yet.</p> : undefined}
      >
        {rows.map((q) => (
          <tr key={q.id} className="align-top">
            <td className="px-4 py-2.5 whitespace-nowrap">
              <Link href={`${FP_BASE_PATH}/financing/${q.id}`} className="font-semibold text-brand-navy hover:underline">
                {q.ref}
              </Link>
            </td>
            <td className="px-4 py-2.5">{countryLabel(q.country)}</td>
            <td className="px-4 py-2.5 whitespace-nowrap">{periodOf(q)}</td>
            <td className="px-4 py-2.5">{SCOPE_LABELS[q.scope]}</td>
            <td className="px-4 py-2.5">
              {q.description}
              {q.costingBasis && <span className="block text-[11px] text-brand-muted">{q.costingBasis}</span>}
            </td>
            <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">
              {q.currency} {formatMoney(q.amount.toString())}
            </td>
            <td className="px-4 py-2.5">
              <Pill tone={STATUS_TONE[q.status] ?? "gray"}>{VALIDATION_LABELS[q.status]}</Pill>
            </td>
            <td className="px-4 py-2.5 text-xs">
              <Link href={`${FP_BASE_PATH}/documents/${q.document.id}`} className="hover:underline">
                {q.document.ref}
              </Link>
              <span className="block text-brand-muted">{q.locator}</span>
            </td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
