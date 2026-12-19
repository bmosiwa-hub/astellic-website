import Link from "next/link";
import { Flash, PageHeader, Pill, Table, btnPrimary, btnSecondary, inputCls } from "@/components/fp-hub/ui";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH, RECOMMENDATION_AREAS } from "@/lib/fp-hub/constants";
import { can, canAccessCountry, countryFilter } from "@/lib/fp-hub/permissions";
import { countryLabel, visibleCountries } from "@/lib/fp-hub/queries";
import { LEVEL_LABELS, REC_STATUS_LABELS, TIMEFRAME_LABELS, type RecStatus } from "@/lib/fp-hub/recommendations";

export const metadata = { title: "Recommendations" };

const TONE: Record<RecStatus, "gray" | "amber" | "green" | "blue"> = { DRAFT: "gray", UNDER_REVIEW: "amber", VALIDATED: "green", SHARED_WITH_STAKEHOLDERS: "blue", ADOPTED: "green", DROPPED: "gray" };

function Sel({ name, label, value, options }: { name: string; label: string; value?: string; options: [string, string][] }) {
  return (
    <label>
      <span className="block text-xs font-semibold text-brand-navy mb-1">{label}</span>
      <select name={name} defaultValue={value ?? ""} className={inputCls}>
        <option value="">All</option>
        {options.map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </label>
  );
}

export default async function RecommendationsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireFpPage("workspace.view");
  const sp = await searchParams;
  const country = sp.country && canAccessCountry(actor.scope, sp.country) ? sp.country : undefined;
  const area = sp.area && sp.area in RECOMMENDATION_AREAS ? sp.area : undefined;
  const status = sp.status && sp.status in REC_STATUS_LABELS ? sp.status : undefined;
  const priority = sp.priority && sp.priority in LEVEL_LABELS ? sp.priority : undefined;
  const [rows, countries] = await Promise.all([
    prisma.fpRecommendation.findMany({
      where: { ...(country ? { countryId: country } : countryFilter(actor.scope)), ...(area ? { area: area as never } : {}), ...(status ? { status: status as never } : {}), ...(priority ? { priority: priority as never } : {}) },
      orderBy: [{ country: { sortOrder: "asc" } }, { area: "asc" }, { ref: "asc" }],
      include: { country: true },
    }),
    visibleCountries(actor.scope),
  ]);
  const counts = await prisma.fpEvidenceLink.groupBy({ by: ["entityId"], where: { entityType: "RECOMMENDATION", entityId: { in: rows.map((r) => r.id) } }, _count: true });
  const nLinks = Object.fromEntries(counts.map((c) => [c.entityId, c._count]));
  const qs = new URLSearchParams(Object.entries({ country, area, status, priority }).filter(([, v]) => v) as [string, string][]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Recommendations register"
        description="Each recommendation states the problem, the action and who is responsible, and links the evidence it rests on. Validation needs a second reviewer and at least one validated evidence entry."
        actions={
          <div className="flex gap-2">
            {can(actor.role, "report.export") && (
              <a href={`/api/fp-hub/recommendations-export?${qs}`} className={btnSecondary}>
                Export CSV
              </a>
            )}
            {can(actor.role, "data.edit") && (
              <Link href={`${FP_BASE_PATH}/recommendations/new${country ? `?country=${country}` : ""}`} className={btnPrimary}>
                New recommendation
              </Link>
            )}
          </div>
        }
      />
      <Flash ok={sp.ok} err={sp.err} />
      <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end bg-white border border-gray-200 rounded-lg p-4">
        <Sel name="country" label="Country" value={country} options={countries.map((c) => [c.id, countryLabel(c)])} />
        <Sel name="area" label="Area" value={area} options={Object.entries(RECOMMENDATION_AREAS)} />
        <Sel name="status" label="Status" value={status} options={Object.entries(REC_STATUS_LABELS)} />
        <Sel name="priority" label="Priority" value={priority} options={Object.entries(LEVEL_LABELS)} />
        <button className={btnSecondary}>Filter</button>
      </form>
      <Table
        head={["Ref", "Country", "Area", "Recommended action", "Responsible", "Priority", "Timeframe", "Evidence", "Status"]}
        empty={rows.length === 0 ? <p className="px-4 py-6 text-sm text-brand-muted">No recommendations match.</p> : undefined}
      >
        {rows.map((r) => (
          <tr key={r.id} className="align-top">
            <td className="px-4 py-2.5 whitespace-nowrap">
              <Link href={`${FP_BASE_PATH}/recommendations/${r.id}`} className="font-semibold text-brand-navy hover:underline">
                {r.ref}
              </Link>
            </td>
            <td className="px-4 py-2.5">{countryLabel(r.country)}</td>
            <td className="px-4 py-2.5 text-xs">{RECOMMENDATION_AREAS[r.area]}</td>
            <td className="px-4 py-2.5 max-w-md">{r.action.length > 160 ? `${r.action.slice(0, 160)}…` : r.action}</td>
            <td className="px-4 py-2.5 text-xs">{r.responsibleInstitution ?? <span className="text-brand-muted">Not stated</span>}</td>
            <td className="px-4 py-2.5 text-xs">{r.priority ? LEVEL_LABELS[r.priority] : "—"}</td>
            <td className="px-4 py-2.5 text-xs">{r.timeframe ? TIMEFRAME_LABELS[r.timeframe].split(" (")[0] : "—"}</td>
            <td className="px-4 py-2.5 text-xs tabular-nums">{nLinks[r.id] ?? <span className="text-amber-800">None</span>}</td>
            <td className="px-4 py-2.5">
              <Pill tone={TONE[r.status]}>{REC_STATUS_LABELS[r.status]}</Pill>
            </td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
