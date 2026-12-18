"use client";

import { startTransition, useActionState, useState } from "react";
import { reviewFinancing, type FinState } from "@/lib/fp-hub/financing-actions";

const btn = "h-9 px-3.5 rounded text-sm font-semibold disabled:opacity-50";
type Mode = null | "REJECT" | "FLAG" | "REOPEN";

/** Decisions on a financing record or requirement. The server re-checks every rule. */
export default function FinReviewPanel({ kind, id, status, seenAt, involved }: { kind: "record" | "requirement"; id: string; status: string; seenAt: string; involved: boolean }) {
  const [state, action, pending] = useActionState<FinState, FormData>(reviewFinancing, {});
  const [mode, setMode] = useState<Mode>(null);
  const open = status === "PENDING_REVIEW" || status === "REQUIRES_VALIDATION";
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => action(data));
  };
  const hidden = (decision: string) => (
    <>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="decision" value={decision} />
      <input type="hidden" name="seenAt" value={seenAt} />
    </>
  );
  if (status === "APPROVED" || status === "AMENDED" || status === "SUPERSEDED") return null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {open && !involved && (
          <form onSubmit={submit}>
            {hidden("APPROVE")}
            <button disabled={pending} className={`${btn} bg-green-700 text-white hover:bg-green-800`}>
              Approve
            </button>
          </form>
        )}
        {status !== "REJECTED" && (
          <button type="button" onClick={() => setMode(mode === "REJECT" ? null : "REJECT")} className={`${btn} border border-gray-300 bg-white text-red-700`}>
            Reject…
          </button>
        )}
        {status === "PENDING_REVIEW" && (
          <button type="button" onClick={() => setMode(mode === "FLAG" ? null : "FLAG")} className={`${btn} border border-gray-300 bg-white text-amber-800`}>
            Needs validation…
          </button>
        )}
        {status !== "PENDING_REVIEW" && (
          <button type="button" onClick={() => setMode(mode === "REOPEN" ? null : "REOPEN")} className={`${btn} border border-gray-300 bg-white text-brand-navy`}>
            Reopen…
          </button>
        )}
      </div>
      {involved && open && <p className="text-xs text-brand-muted">You created or edited this, so another reviewer must validate it.</p>}
      {mode && (
        <form onSubmit={submit} className="space-y-2 max-w-xl">
          {hidden(mode)}
          <label className="block">
            <span className="block text-[11px] font-semibold text-brand-navy mb-0.5">
              {mode === "REJECT" ? "Why is it rejected?" : mode === "FLAG" ? "What needs validating, and by whom?" : "Why reopen it?"}
            </span>
            <textarea name="reason" required rows={2} maxLength={2000} className="w-full rounded border border-gray-300 bg-white px-2.5 py-1.5 text-sm" />
          </label>
          <button disabled={pending} className={`${btn} bg-brand-navy text-white`}>
            {mode === "REJECT" ? "Reject" : mode === "FLAG" ? "Flag for validation" : "Reopen"}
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
