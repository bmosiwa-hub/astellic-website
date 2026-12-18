"use client";

import { startTransition, useActionState, useState } from "react";
import { saveFinancing, saveRequirement, type FinState } from "@/lib/fp-hub/financing-actions";
import { SCOPE_LABELS, STAGE_LABELS } from "@/lib/fp-hub/constants";
import type { FormOptions } from "@/lib/fp-hub/financing-queries";

const input =
  "w-full h-9 rounded border border-gray-300 bg-white px-2.5 text-sm text-brand-navy focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/15 outline-none";
const area = `${input} h-auto py-1.5`;

function F({ label, hint, children, wide }: { label: string; hint?: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <label className={`block ${wide ? "sm:col-span-2 lg:col-span-3" : ""}`}>
      <span className="block text-xs font-semibold text-brand-navy mb-1">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-brand-muted mt-1">{hint}</span>}
    </label>
  );
}

export type FinInitial = Partial<Record<string, string>>;

/**
 * Record or edit a financing figure ("record") or a costed requirement ("requirement").
 * Every rule is enforced again on the server; this form only guides.
 */
export default function FinancingForm({
  kind,
  options,
  initial,
  evidence,
  submitLabel,
}: {
  kind: "record" | "requirement";
  options: FormOptions;
  initial: FinInitial;
  /** Shown when the record is built from a validated evidence entry. */
  evidence?: { ref: string; line: string; quote: string | null; locator: string };
  submitLabel: string;
}) {
  const [state, action, pending] = useActionState<FinState, FormData>(kind === "record" ? saveFinancing : saveRequirement, {});
  const [countryId, setCountryId] = useState(initial.countryId ?? options.countries[0]?.id ?? "");
  const [convert, setConvert] = useState(!!initial.convertedCurrency);
  const country = options.countries.find((c) => c.id === countryId);
  const docs = options.documents.filter((d) => !d.countryId || d.countryId === countryId);
  const locked = !!initial.id || !!initial.supersedesId; // country can't change on edit or new version

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    if (!convert) for (const k of ["convertedCurrency", "exchangeRate", "exchangeRateDate", "exchangeRateSource"]) data.delete(k);
    startTransition(() => action(data));
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      {initial.supersedesId && <input type="hidden" name="supersedesId" value={initial.supersedesId} />}
      {initial.extractId && <input type="hidden" name="extractId" value={initial.extractId} />}

      {evidence && (
        <div className="rounded border border-teal-200 bg-teal-50/60 p-3 text-sm">
          <p className="text-xs font-semibold text-brand-navy">From validated evidence {evidence.ref}</p>
          <p className="mt-0.5">{evidence.line}</p>
          {evidence.quote && <p className="mt-1 text-xs italic text-gray-700">“{evidence.quote}” ({evidence.locator})</p>}
          <p className="mt-1 text-[11px] text-brand-muted">Fields are pre-filled only where the evidence states them. Anything you add or change needs a note on where the source says it.</p>
        </div>
      )}

      <fieldset className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <legend className="sr-only">Where the figure applies</legend>
        <F label="Country">
          {locked ? (
            <>
              <input type="hidden" name="countryId" value={countryId} />
              <p className="h-9 flex items-center text-sm">{country?.label}</p>
            </>
          ) : (
            <select name="countryId" value={countryId} onChange={(e) => setCountryId(e.target.value)} className={input} required>
              {options.countries.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          )}
        </F>
        <F label="Financial year" hint={country?.years.length ? "Or leave empty and give the period as reported." : "No financial years defined for this country yet (Admin → Country workspaces). Give the period as reported."}>
          <select key={countryId} name="financialYearId" defaultValue={initial.financialYearId ?? ""} className={input}>
            <option value="">Not a defined financial year</option>
            {country?.years.map((y) => (
              <option key={y.id} value={y.id}>
                {y.label}
              </option>
            ))}
          </select>
        </F>
        <F label="Period as reported" hint="Only when no financial year applies, e.g. “CY2024”, “Jan–Jun 2025”.">
          <input name="reportingPeriod" defaultValue={initial.reportingPeriod ?? ""} maxLength={100} className={input} />
        </F>
        {kind === "record" && (
          <F label="Financing stage" hint="Never mixed in calculations.">
            <select name="stage" defaultValue={initial.stage ?? ""} required className={input}>
              <option value="" disabled>
                Choose…
              </option>
              {Object.entries(STAGE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </F>
        )}
        <F label="Scope" hint="What the amount covers. Only the same scope is compared.">
          <select name="scope" defaultValue={initial.scope ?? ""} required className={input}>
            <option value="" disabled>
              Choose…
            </option>
            {Object.entries(SCOPE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </F>
        {kind === "requirement" && (
          <F label="Description" hint="e.g. “CIP total requirement, FP commodities”">
            <input name="description" defaultValue={initial.description ?? ""} required maxLength={500} className={input} />
          </F>
        )}
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <legend className="text-sm font-semibold text-brand-navy mb-2">Amount, exactly as reported</legend>
        <F label="Amount" hint="Full amount in units (e.g. 1,250,500,000), at most 2 decimals.">
          <input name="amount" defaultValue={initial.amount ?? ""} required inputMode="decimal" maxLength={60} className={`${input} tabular-nums`} />
        </F>
        <F label="Currency (ISO)" hint="As stated in the source. Never assumed.">
          <input name="currency" defaultValue={initial.currency ?? ""} required maxLength={3} pattern="[A-Za-z]{3}" className={`${input} uppercase`} />
        </F>
        {kind === "requirement" && (
          <F label="Costing basis" hint="e.g. “CIP costing, medium scenario”">
            <input name="costingBasis" defaultValue={initial.costingBasis ?? ""} maxLength={300} className={input} />
          </F>
        )}
      </fieldset>

      {kind === "record" && (
        <>
          <fieldset className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <legend className="text-sm font-semibold text-brand-navy mb-2">Who and how</legend>
            <F label="Funding source" hint="Administrators add named funders under Reference data.">
              <select name="sourceId" defaultValue={initial.sourceId ?? ""} required className={input}>
                <option value="" disabled>
                  Choose…
                </option>
                {options.sources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </F>
            <F label="Financing agent / channel">
              <select name="agentId" defaultValue={initial.agentId ?? ""} className={input}>
                <option value="">Not stated</option>
                {options.agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </F>
            <F label="Recipient">
              <input name="recipient" defaultValue={initial.recipient ?? ""} maxLength={200} className={input} />
            </F>
            <F label="Instrument" hint="e.g. on-budget grant, direct procurement, loan">
              <input name="instrument" defaultValue={initial.instrument ?? ""} maxLength={200} className={input} />
            </F>
            <F label="On budget?">
              <select name="onBudget" defaultValue={initial.onBudget ?? ""} className={input}>
                <option value="">Not stated</option>
                <option value="yes">On budget</option>
                <option value="no">Off budget</option>
              </select>
            </F>
            <F label="Expenditure category">
              <input name="expenditureCategory" defaultValue={initial.expenditureCategory ?? ""} maxLength={200} className={input} />
            </F>
          </fieldset>

          <fieldset className="space-y-3">
            <label className="flex items-center gap-2 text-sm font-semibold text-brand-navy">
              <input type="checkbox" checked={convert} onChange={(e) => setConvert(e.target.checked)} />
              Add an explicit currency conversion
            </label>
            {convert && (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 rounded border border-gray-200 bg-gray-50 p-3">
                <F label="Convert to (ISO)">
                  <input name="convertedCurrency" defaultValue={initial.convertedCurrency ?? ""} required maxLength={3} className={`${input} uppercase`} />
                </F>
                <F label="Rate" hint="Units of the target currency per 1 unit reported.">
                  <input name="exchangeRate" defaultValue={initial.exchangeRate ?? ""} required inputMode="decimal" maxLength={30} className={input} />
                </F>
                <F label="Rate date">
                  <input type="date" name="exchangeRateDate" defaultValue={initial.exchangeRateDate ?? ""} required className={input} />
                </F>
                <F label="Rate source" hint="e.g. central bank mid-rate">
                  <input name="exchangeRateSource" defaultValue={initial.exchangeRateSource ?? ""} required maxLength={200} className={input} />
                </F>
                <p className="sm:col-span-2 lg:col-span-4 text-[11px] text-brand-muted">The converted amount is calculated exactly from the rate. The reported amount is always kept.</p>
              </div>
            )}
          </fieldset>
        </>
      )}

      <fieldset className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <legend className="text-sm font-semibold text-brand-navy mb-2">Source</legend>
        <F label="Source document">
          <select key={countryId} name="documentId" defaultValue={initial.documentId ?? ""} required className={input}>
            <option value="" disabled>
              Choose…
            </option>
            {docs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </F>
        <F label="Exact location" hint="Page, table, sheet and row: enough to find the figure again.">
          <input name="locator" defaultValue={initial.locator ?? ""} required maxLength={300} className={input} />
        </F>
        <F label={initial.supersedesId ? "What does this version correct, and where does the source say so?" : "Basis (where the source states anything not in the evidence entry)"} wide>
          <textarea name="basis" defaultValue={initial.basis ?? ""} rows={2} maxLength={2000} required={!!initial.supersedesId} className={area} />
        </F>
        <F label="Notes" wide>
          <textarea name="notes" defaultValue={initial.notes ?? ""} rows={2} maxLength={2000} className={area} />
        </F>
      </fieldset>

      {state.error && (
        <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
          {state.error}
        </p>
      )}
      <div className="flex items-center gap-3">
        <button disabled={pending} className="h-10 px-5 rounded bg-brand-navy text-white text-sm font-semibold disabled:opacity-50">
          {pending ? "Saving…" : submitLabel}
        </button>
        <p className="text-xs text-brand-muted">Saved records await review by another team member before they are used in analysis.</p>
      </div>
    </form>
  );
}
