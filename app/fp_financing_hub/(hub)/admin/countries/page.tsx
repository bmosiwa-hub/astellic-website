import { Flash, Notice, PageHeader, Panel, Pill, btnDanger, btnPrimary, btnSecondary, fmtDate, inputCls, textareaCls } from "@/components/fp-hub/ui";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { addCountry, addFinancialYear, deleteFinancialYear, saveCountry } from "@/lib/fp-hub/admin-actions";

export const metadata = { title: "Country workspaces" };

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="block text-xs font-semibold text-brand-navy mb-1">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-brand-muted mt-1">{hint}</span>}
    </label>
  );
}

export default async function CountriesAdminPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireFpPage("country.manage");
  const sp = await searchParams;
  const countries = await prisma.fpCountry.findMany({
    orderBy: [{ sortOrder: "asc" }, { slotLabel: "asc" }],
    include: { financialYears: { orderBy: { startDate: "asc" } }, _count: { select: { documents: true, financing: true } } },
  });

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title="Country workspaces"
        description="Name a workspace once the client confirms the country. Adding a country needs no code change. Nothing about a country is assumed: currency and fiscal-year dates are entered from source documents."
        actions={
          <form action={addCountry}>
            <button className={btnPrimary}>Add workspace</button>
          </form>
        }
      />
      <Flash ok={sp.ok} err={sp.err} />

      {countries.map((c) => (
        <Panel
          key={c.id}
          title={`${c.slotLabel}${c.name ? `: ${c.name}` : ""}`}
          actions={
            <div className="flex gap-1.5">
              {c.isPilot && <Pill tone="navy">Pilot</Pill>}
              {c.confirmed ? <Pill tone="green">Confirmed</Pill> : <Pill tone="amber">Unconfirmed</Pill>}
              {c.archived && <Pill>Archived</Pill>}
            </div>
          }
        >
          <div id={`c-${c.id}`} className="scroll-mt-6" />
          <form action={saveCountry} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <input type="hidden" name="id" value={c.id} />
            <Field label="Country name">
              <input name="name" defaultValue={c.name ?? ""} placeholder="Not yet confirmed" className={inputCls} />
            </Field>
            <Field label="ISO code" hint="ISO 3166-1 alpha-3, e.g. MWI">
              <input name="isoCode" defaultValue={c.isoCode ?? ""} maxLength={3} className={`${inputCls} uppercase`} />
            </Field>
            <Field label="National currency" hint="ISO 4217, e.g. MWK">
              <input name="localCurrency" defaultValue={c.localCurrency ?? ""} maxLength={3} className={`${inputCls} uppercase`} />
            </Field>
            <Field label="Fiscal year usually starts" hint="Guide only; each year's dates are entered below">
              <select name="fiscalYearStartMonth" defaultValue={c.fiscalYearStartMonth ?? ""} className={inputCls}>
                <option value="">Not set</option>
                {MONTHS.map((m, i) => (
                  <option key={m} value={i + 1}>
                    {m}
                  </option>
                ))}
              </select>
            </Field>
            <div className="sm:col-span-2 lg:col-span-4">
              <Field label="Notes">
                <textarea name="notes" defaultValue={c.notes ?? ""} rows={2} className={textareaCls} />
              </Field>
            </div>
            <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center gap-5 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" name="confirmed" defaultChecked={c.confirmed} /> Confirmed by client
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" name="isPilot" defaultChecked={c.isPilot} /> Pilot
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" name="archived" defaultChecked={c.archived} /> Archived (hidden from dashboard)
              </label>
              <span className="text-xs text-brand-muted">
                {c._count.documents} document(s), {c._count.financing} financing record(s)
              </span>
              <button className={`${btnSecondary} ml-auto`}>Save workspace</button>
            </div>
          </form>

          <div className="mt-6 pt-5 border-t border-gray-100">
            <h3 className="text-xs font-bold uppercase tracking-wider text-brand-muted mb-3">Financial years</h3>
            {c.financialYears.length === 0 ? (
              <p className="text-sm text-brand-muted mb-3">None defined.</p>
            ) : (
              <ul className="mb-4 divide-y divide-gray-100 border border-gray-100 rounded">
                {c.financialYears.map((fy) => (
                  <li key={fy.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <span>
                      <strong className="text-brand-navy">{fy.label}</strong>{" "}
                      <span className="text-brand-muted">
                        {fmtDate(fy.startDate)} – {fmtDate(fy.endDate)}
                      </span>
                    </span>
                    <form action={deleteFinancialYear}>
                      <input type="hidden" name="id" value={fy.id} />
                      <button className={`${btnDanger} h-8 px-3 text-xs`}>Remove</button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
            <form action={addFinancialYear} className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="countryId" value={c.id} />
              <Field label="Label (as the country writes it)">
                <input name="label" required placeholder="e.g. 2024/25" className={`${inputCls} w-40`} />
              </Field>
              <Field label="Start date">
                <input name="startDate" type="date" required className={`${inputCls} w-44`} />
              </Field>
              <Field label="End date">
                <input name="endDate" type="date" required className={`${inputCls} w-44`} />
              </Field>
              <button className={btnSecondary}>Add financial year</button>
            </form>
          </div>
        </Panel>
      ))}

      <Notice tone="info">Workspaces are archived rather than deleted, so evidence and figures stay traceable.</Notice>
    </div>
  );
}
