"use client";

import { startTransition, useActionState, useState } from "react";
import { reviewExtract, type ReviewState } from "@/lib/fp-hub/review-actions";
import { FIGURE_KINDS, SCOPE_LABELS, STAGE_LABELS } from "@/lib/fp-hub/constants";

const input =
  "w-full h-9 rounded border border-gray-300 bg-white px-2.5 text-sm text-brand-navy focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/15 outline-none";
const btn = "h-9 px-3.5 rounded text-sm font-semibold disabled:opacity-50";

type Mode = null | "AMEND" | "REJECT" | "FLAG" | "REOPEN";

function F({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-[11px] font-semibold text-brand-navy mb-0.5">{label}</span>
      {children}
    </label>
  );
}

/**
 * Decision controls for one evidence entry. The server re-checks every rule;
 * this only hides what can't apply (e.g. approving your own entry).
 */
export default function ReviewPanel({
  id,
  kind,
  status,
  seenAt,
  value,
  ownEntry,
  back,
}: {
  id: string;
  kind: string;
  status: string;
  seenAt: string;
  value: Record<string, string | null>;
  ownEntry: boolean;
  back: string;
}) {
  const [state, action, pending] = useActionState<ReviewState, FormData>(reviewExtract, {});
  const [mode, setMode] = useState<Mode>(null);
  const validated = status === "APPROVED" || status === "AMENDED";
  const open = status === "PENDING_REVIEW" || status === "REQUIRES_VALIDATION";
  const isFigure = FIGURE_KINDS.includes(kind);

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => action(data));
  };
  const hidden = (decision: string) => (
    <>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="decision" value={decision} />
      <input type="hidden" name="seenAt" value={seenAt} />
      <input type="hidden" name="back" value={back} />
    </>
  );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {open && !ownEntry && (
          <form onSubmit={submit}>
            {hidden("APPROVE")}
            <button disabled={pending} className={`${btn} bg-green-700 text-white hover:bg-green-800`}>
              Approve as recorded
            </button>
          </form>
        )}
        {open && !ownEntry && (
          <button type="button" onClick={() => setMode(mode === "AMEND" ? null : "AMEND")} className={`${btn} border border-gray-300 bg-white text-brand-navy`}>
            Correct and approve…
          </button>
        )}
        {status !== "REJECTED" && !validated && (
          <button type="button" onClick={() => setMode(mode === "REJECT" ? null : "REJECT")} className={`${btn} border border-gray-300 bg-white text-red-700`}>
            Reject…
          </button>
        )}
        {status === "PENDING_REVIEW" && (
          <button type="button" onClick={() => setMode(mode === "FLAG" ? null : "FLAG")} className={`${btn} border border-gray-300 bg-white text-amber-800`}>
            Needs validation…
          </button>
        )}
        {status !== "PENDING_REVIEW" && status !== "SUPERSEDED" && (
          <button type="button" onClick={() => setMode(mode === "REOPEN" ? null : "REOPEN")} className={`${btn} border border-gray-300 bg-white text-brand-navy`}>
            Reopen…
          </button>
        )}
      </div>
      {ownEntry && open && <p className="text-xs text-brand-muted">You entered this, so another reviewer must validate it.</p>}

      {mode && mode !== "AMEND" && (
        <form onSubmit={submit} className="space-y-2 max-w-xl">
          {hidden(mode)}
          <F label={mode === "REJECT" ? "Why is it rejected?" : mode === "FLAG" ? "What needs validating, and by whom?" : "Why reopen it?"}>
            <textarea name="reason" required rows={2} maxLength={2000} className={`${input} h-auto py-1.5`} />
          </F>
          <button disabled={pending} className={`${btn} bg-brand-navy text-white`}>
            {mode === "REJECT" ? "Reject" : mode === "FLAG" ? "Flag for validation" : "Reopen"}
          </button>
        </form>
      )}

      {mode === "AMEND" && (
        <form onSubmit={submit} className="space-y-3 rounded border border-gray-200 bg-gray-50 p-3">
          {hidden("AMEND")}
          <p className="text-xs text-brand-muted">
            Correct what differs from the source. The original entry is kept unchanged alongside your correction.
          </p>
          <F label="Summary">
            <textarea name="summary" required rows={2} maxLength={4000} defaultValue={value.text ?? ""} className={`${input} h-auto py-1.5`} />
          </F>
          {isFigure && (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <F label="Amount as printed">
                <input name="amount" defaultValue={value.amountAsReported ?? ""} maxLength={60} className={input} />
              </F>
              <F label="Scale stated">
                <select name="scale" defaultValue={value.scale ?? "units"} className={input}>
                  <option value="units">Units (as printed)</option>
                  <option value="thousands">Thousands</option>
                  <option value="millions">Millions</option>
                  <option value="billions">Billions</option>
                </select>
              </F>
              <F label="Currency (ISO)">
                <input name="currency" defaultValue={value.currency ?? ""} maxLength={3} className={`${input} uppercase`} />
              </F>
              <F label="Stage">
                <select name="stage" defaultValue={value.stage ?? ""} className={input}>
                  <option value="">Not stated</option>
                  {Object.entries(STAGE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </F>
              <F label="Scope">
                <select name="scope" defaultValue={value.scope ?? ""} className={input}>
                  <option value="">Not stated</option>
                  {Object.entries(SCOPE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </F>
              <F label="Period as reported">
                <input name="period" defaultValue={value.period ?? ""} maxLength={100} className={input} />
              </F>
              <F label="Funding source">
                <input name="fundingSource" defaultValue={value.source ?? ""} maxLength={200} className={input} />
              </F>
              <F label="Agent / channel">
                <input name="agent" defaultValue={value.agent ?? ""} maxLength={200} className={input} />
              </F>
            </div>
          )}
          {kind === "INDICATOR_VALUE" && (
            <div className="grid gap-2 sm:grid-cols-4">
              <F label="Value">
                <input name="indicatorValue" defaultValue={value.value ?? ""} maxLength={60} className={input} />
              </F>
              <F label="Unit">
                <input name="unit" defaultValue={value.unit ?? ""} maxLength={40} className={input} />
              </F>
              <F label="Population">
                <input name="population" defaultValue={value.population ?? ""} maxLength={200} className={input} />
              </F>
              <F label="Period">
                <input name="period" defaultValue={value.period ?? ""} maxLength={100} className={input} />
              </F>
            </div>
          )}
          <F label="What was corrected, and against which part of the source?">
            <textarea name="reason" required rows={2} maxLength={2000} className={`${input} h-auto py-1.5`} />
          </F>
          <button disabled={pending} className={`${btn} bg-green-700 text-white`}>
            Approve with correction
          </button>
        </form>
      )}

      {state.error && (
        <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
          {state.error}
        </p>
      )}
    </div>
  );
}
