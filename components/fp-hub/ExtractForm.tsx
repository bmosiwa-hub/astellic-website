"use client";

import { startTransition, useActionState, useState } from "react";
import { createExtract, type FormState } from "@/lib/fp-hub/evidence-actions";
import { EXTRACT_KIND_LABELS, FIGURE_KINDS, LOCATOR_LABELS, SCOPE_LABELS, STAGE_LABELS, STATEMENT_LABELS, THEMES } from "@/lib/fp-hub/constants";

const input =
  "w-full h-10 rounded border border-gray-300 bg-white px-3 text-sm text-brand-navy focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/15 outline-none";

function F({ label, hint, children, wide }: { label: string; hint?: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <label className={`block ${wide ? "sm:col-span-2 lg:col-span-3" : ""}`}>
      <span className="block text-xs font-semibold text-brand-navy mb-1">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-brand-muted mt-1">{hint}</span>}
    </label>
  );
}

const sel = (entries: Record<string, string>, name: string, def = "", empty?: string) => (
  <select name={name} defaultValue={def} className={input}>
    {empty !== undefined && <option value="">{empty}</option>}
    {Object.entries(entries).map(([k, v]) => (
      <option key={k} value={k}>
        {v}
      </option>
    ))}
  </select>
);

export default function ExtractForm({ documentId, initialLocatorType, initialLocator }: { documentId: string; initialLocatorType?: string; initialLocator?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createExtract, {});
  const [kind, setKind] = useState("FINANCING_FIGURE");
  const isFigure = FIGURE_KINDS.includes(kind);
  return (
    <form
      // Submitted by hand: React resets a form after an action, which would wipe the entries when the server reports a problem.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="space-y-4">
      <input type="hidden" name="documentId" value={documentId} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <F label="Location type">{sel(LOCATOR_LABELS, "locatorType", initialLocatorType ?? "PAGE")}</F>
        <F label="Exact location" hint="e.g. p. 34, Table 4.2 · Sheet 'Recurrent', row 118">
          <input key={initialLocator} name="locator" required maxLength={300} defaultValue={initialLocator ?? ""} className={input} />
        </F>
        <F label="Kind of information">
          <select name="kind" value={kind} onChange={(e) => setKind(e.target.value)} className={input}>
            {Object.entries(EXTRACT_KIND_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </F>
        <F label="Summary of the information" wide>
          <textarea name="summary" required rows={2} maxLength={4000} className={`${input} h-auto py-2`} />
        </F>
        <F label="Verbatim quote (copy from the document)" wide>
          <textarea name="quote" rows={2} maxLength={8000} className={`${input} h-auto py-2`} />
        </F>
      </div>

      {isFigure && (
        <fieldset className="rounded border border-gray-200 px-4 py-3">
          <legend className="text-xs font-semibold text-brand-navy px-1">Figure, exactly as reported. Leave a field empty if the source doesn&rsquo;t state it.</legend>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mt-1">
            <F label="Amount as printed" hint="e.g. 2.5 or 1,234,567 or (250)">
              <input name="amount" maxLength={60} className={input} />
            </F>
            <F label="Scale stated in the source">{sel({ units: "Units (as printed)", thousands: "Thousands", millions: "Millions", billions: "Billions" }, "scale", "units")}</F>
            <F label="Currency (ISO)" hint="Empty if not stated">
              <input name="currency" maxLength={3} className={`${input} uppercase`} />
            </F>
            <F label="Financing stage">{sel(STAGE_LABELS, "stage", "", "Not stated")}</F>
            <F label="Scope">{sel(SCOPE_LABELS, "scope", "", "Not stated")}</F>
            <F label="Period as reported" hint="e.g. FY2023/24">
              <input name="period" maxLength={100} className={input} />
            </F>
            <F label="Funding source">
              <input name="fundingSource" maxLength={200} className={input} />
            </F>
            <F label="Financing agent / channel">
              <input name="agent" maxLength={200} className={input} />
            </F>
          </div>
        </fieldset>
      )}
      {kind === "INDICATOR_VALUE" && (
        <fieldset className="rounded border border-gray-200 px-4 py-3">
          <legend className="text-xs font-semibold text-brand-navy px-1">Indicator value, as reported</legend>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mt-1">
            <F label="Value">
              <input name="indicatorValue" maxLength={60} className={input} />
            </F>
            <F label="Unit">
              <input name="unit" maxLength={40} placeholder="%" className={input} />
            </F>
            <F label="Population / denominator">
              <input name="population" maxLength={200} placeholder="e.g. married women 15–49" className={input} />
            </F>
            <F label="Period">
              <input name="period" maxLength={100} className={input} />
            </F>
          </div>
        </fieldset>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <F label="Statement type" hint="Fact reported by the source, or your interpretation">
          {sel(STATEMENT_LABELS, "statementType", "REPORTED_FACT")}
        </F>
        <F label="Thematic category">
          <select name="thematicCategory" defaultValue="" className={input}>
            <option value="">—</option>
            {THEMES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </F>
        <F label="Confidence in the source">{sel({ HIGH: "High", MEDIUM: "Medium", LOW: "Low" }, "confidence", "", "Not rated")}</F>
        <F label="Notes">
          <input name="notes" maxLength={4000} className={input} />
        </F>
      </div>

      {state.error && (
        <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
          {state.error}
        </p>
      )}
      <button disabled={pending} className="h-10 px-5 rounded bg-brand-navy text-white text-sm font-semibold disabled:opacity-60">
        {pending ? "Recording…" : "Record evidence (for review)"}
      </button>
    </form>
  );
}
