import Link from "next/link";
import { PageHeader, Pill, Table, btnSecondary, fmtDate, inputCls } from "@/components/fp-hub/ui";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { EXTRACT_KIND_LABELS, FP_BASE_PATH, LOCATOR_LABELS, STATEMENT_LABELS, THEMES, VALIDATION_LABELS } from "@/lib/fp-hub/constants";
import { effectiveValue, listRegister, pubDate, registerFilters, valueLine } from "@/lib/fp-hub/evidence-queries";
import { can } from "@/lib/fp-hub/permissions";
import { countryLabel, visibleCountries } from "@/lib/fp-hub/queries";

export const metadata = { title: "Evidence register" };

const STATUS_TONE = { PENDING_REVIEW: "amber", APPROVED: "green", AMENDED: "green", REJECTED: "gray", REQUIRES_VALIDATION: "red", SUPERSEDED: "gray" } as const;

function Select({ name, value, label, options }: { name: string; value: string; label: string; options: [string, string][] }) {
  return (
    <label>
      <span className="block text-xs font-semibold text-brand-navy mb-1">{label}</span>
      <select name={name} defaultValue={value} className={inputCls}>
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

export default async function RegisterPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const actor = await requireFpPage("workspace.view");
  const sp = await searchParams;
  const f = registerFilters(sp);
  const [rows, countries] = await Promise.all([listRegister(actor.scope, f), visibleCountries(actor.scope)]);
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Evidence register"
        description="Every located piece of information, with its source and validation status. Entries are recorded from a document's page; nothing here is used in analysis or reports until it has been validated."
        actions={
          can(actor.role, "report.export") ? (
            <a href={`/api/fp-hub/evidence-export${qs ? `?${qs}` : ""}`} className={btnSecondary}>
              Export CSV
            </a>
          ) : undefined
        }
      />

      <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-7 items-end bg-white border border-gray-200 rounded-lg p-4">
        <label className="lg:col-span-2">
          <span className="block text-xs font-semibold text-brand-navy mb-1">Search</span>
          <input name="q" defaultValue={f.q} placeholder="Text, quote, EV ref, location, document" className={inputCls} />
        </label>
        <Select
          name="country"
          value={f.country}
          label="Country"
          options={[["global", "Cross-country / global"], ...countries.map((c) => [c.id, countryLabel(c)] as [string, string])]}
        />
        <Select name="status" value={f.status} label="Validation" options={Object.entries(VALIDATION_LABELS)} />
        <Select name="kind" value={f.kind} label="Kind" options={Object.entries(EXTRACT_KIND_LABELS)} />
        <Select name="theme" value={f.theme} label="Theme" options={THEMES.map((t) => [t, t])} />
        <div className="flex gap-2 items-end">
          <Select name="statement" value={f.statement} label="Statement" options={Object.entries(STATEMENT_LABELS)} />
          <button className={btnSecondary}>Filter</button>
        </div>
        {f.doc && <input type="hidden" name="doc" value={f.doc} />}
      </form>

      <Table
        head={["Evidence", "Information", "Source", "Location", "Status", "Reviewed"]}
        empty={rows.length === 0 ? <p className="px-4 py-8 text-center text-sm text-brand-muted">No evidence entries match.</p> : undefined}
      >
        {rows.map((r) => {
          const v = valueLine(effectiveValue(r));
          return (
            <tr key={r.id} className="align-top">
              <td className="px-4 py-3 whitespace-nowrap">
                <Link href={`${FP_BASE_PATH}/evidence/${r.id}`} className="font-mono text-xs text-brand-navy hover:underline">
                  {r.ref}
                </Link>
                <p className="text-[11px] text-brand-muted">{r.country ? countryLabel(r.country) : "Global"}</p>
              </td>
              <td className="px-4 py-3 min-w-72 max-w-xl">
                <p className="text-xs text-brand-muted">
                  {EXTRACT_KIND_LABELS[r.kind]} · {STATEMENT_LABELS[r.statementType]}
                  {r.thematicCategory ? ` · ${r.thematicCategory}` : ""}
                </p>
                <p className="text-sm text-gray-800">{String(effectiveValue(r).text ?? r.summary)}</p>
                {v && <p className="text-xs font-semibold text-brand-navy mt-0.5">{v}</p>}
              </td>
              <td className="px-4 py-3 min-w-56">
                <Link href={`${FP_BASE_PATH}/documents/${r.document.id}`} className="text-sm text-brand-navy hover:underline">
                  {r.document.title}
                </Link>
                <p className="text-[11px] text-brand-muted">
                  {r.document.ref} · {r.document.publisher ?? "Publisher not recorded"}
                  {pubDate(r.document) ? ` · ${pubDate(r.document)}` : ""}
                  {r.document.reportingPeriod ? ` · ${r.document.reportingPeriod}` : ""}
                </p>
              </td>
              <td className="px-4 py-3 text-xs">
                <p className="text-[11px] text-brand-muted">{LOCATOR_LABELS[r.locatorType]}</p>
                {r.locator}
              </td>
              <td className="px-4 py-3">
                <Pill tone={STATUS_TONE[r.status]}>{VALIDATION_LABELS[r.status]}</Pill>
                <p className="text-[11px] text-brand-muted mt-1">
                  {r.origin === "AI_EXTRACTED" ? "AI-suggested" : "Manual"}
                  {r.confidence ? ` · ${r.confidence.toLowerCase()} confidence` : ""}
                </p>
              </td>
              <td className="px-4 py-3 text-xs whitespace-nowrap">
                {r.reviewer ? (
                  <>
                    {r.reviewer.user.name}
                    <p className="text-[11px] text-brand-muted">{fmtDate(r.reviewedAt)}</p>
                  </>
                ) : (
                  <span className="text-brand-muted">—</span>
                )}
              </td>
            </tr>
          );
        })}
      </Table>
      {rows.length === 500 && <p className="text-xs text-brand-muted">Showing the 500 most recent entries. Narrow the filters, or export to see all.</p>}
    </div>
  );
}
