import Link from "next/link";
import ActionForm from "@/components/fp-hub/ActionForm";
import { Flash, PageHeader, Panel, Pill, Table, fmtDate, inputCls } from "@/components/fp-hub/ui";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH } from "@/lib/fp-hub/constants";
import { can, canAccessCountry } from "@/lib/fp-hub/permissions";
import { countryLabel, visibleCountries } from "@/lib/fp-hub/queries";
import { createReport } from "@/lib/fp-hub/report-actions";
import { REPORT_STATUS, REPORT_TYPES, type ReportStatus } from "@/lib/fp-hub/report-model";

export const metadata = { title: "Reports" };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const actor = await requireFpPage("workspace.view");
  const sp = await searchParams;
  const countries = await visibleCountries(actor.scope);
  const all = await prisma.fpReport.findMany({ orderBy: { updatedAt: "desc" }, include: { country: true, createdBy: { select: { user: { select: { name: true } } } } } });
  // A report is listed only if the member can see every country it covers.
  const rows = all.filter((r) => (r.countryId ? [r.countryId] : r.countryIds).every((c) => canAccessCountry(actor.scope, c)));
  const label = (id: string) => {
    const c = countries.find((x) => x.id === id);
    return c ? countryLabel(c) : "?";
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        description="Reports are built from validated data only. Write the analysis in each section, cite sources by reference (e.g. [EV-00012]), then send for review. Final versions are locked and export to Word and PDF."
      />
      <Flash ok={sp.ok} err={sp.err} />
      <Table head={["Report", "Type", "Countries", "Version", "Status", "Created by", "Updated"]} empty={rows.length === 0 ? <p className="px-4 py-6 text-sm text-brand-muted">No reports yet.</p> : undefined}>
        {rows.map((r) => (
          <tr key={r.id}>
            <td className="px-4 py-2.5">
              <Link href={`${FP_BASE_PATH}/reports/${r.id}`} className="font-semibold text-brand-navy hover:underline">
                {r.title}
              </Link>
            </td>
            <td className="px-4 py-2.5 text-xs">{REPORT_TYPES[r.type] ?? r.type}</td>
            <td className="px-4 py-2.5 text-xs">{r.country ? countryLabel(r.country) : r.countryIds.map(label).join(", ")}</td>
            <td className="px-4 py-2.5 tabular-nums">{r.version}</td>
            <td className="px-4 py-2.5">
              <Pill tone={REPORT_STATUS[r.status as ReportStatus].tone}>{REPORT_STATUS[r.status as ReportStatus].label}</Pill>
            </td>
            <td className="px-4 py-2.5 text-xs">{r.createdBy.user.name}</td>
            <td className="px-4 py-2.5 text-xs whitespace-nowrap">{fmtDate(r.updatedAt, true)}</td>
          </tr>
        ))}
      </Table>

      {can(actor.role, "report.generate") && countries.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="New country financing snapshot">
            <ActionForm action={createReport} submit="Create snapshot" className="space-y-3">
              <input type="hidden" name="type" value="COUNTRY_SNAPSHOT" />
              <label className="block">
                <span className="block text-xs font-semibold text-brand-navy mb-1">Country</span>
                <select name="countryId" className={inputCls} defaultValue={countries.find((c) => c.isPilot)?.id ?? countries[0].id}>
                  {countries.map((c) => (
                    <option key={c.id} value={c.id}>
                      {countryLabel(c)}
                    </option>
                  ))}
                </select>
              </label>
              <p className="text-xs text-brand-muted">
                Twelve sections: executive summary, context, financing landscape, domestic and external financing, budget execution, commodities, sustainability, roadmap, recommendations and data gaps, plus a references annex.
              </p>
            </ActionForm>
          </Panel>
          <Panel title="New recommendation matrix">
            <ActionForm action={createReport} submit="Create matrix" className="space-y-3">
              <input type="hidden" name="type" value="RECOMMENDATION_MATRIX" />
              <fieldset className="grid grid-cols-2 gap-1 text-sm">
                <legend className="text-xs font-semibold text-brand-navy mb-1">Countries</legend>
                {countries.map((c) => (
                  <label key={c.id} className="flex items-center gap-2">
                    <input type="checkbox" name="countryIds" value={c.id} defaultChecked />
                    {countryLabel(c)}
                  </label>
                ))}
              </fieldset>
              <p className="text-xs text-brand-muted">Validated, shared and adopted recommendations, with responsible institution, financing implications, advocacy entry point, timeframe and indicator of success.</p>
            </ActionForm>
          </Panel>
        </div>
      )}
    </div>
  );
}
