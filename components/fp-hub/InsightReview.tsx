"use client";

import { useState, type ReactNode } from "react";
import { editInsight, publishClean, publishInsight, setInsightStatus, type InsightResult } from "@/lib/fp-hub/insight-actions";
import { btnPrimary, btnSecondary, inputCls } from "./ui";

export interface ReviewInsight {
  id: string;
  ref: string;
  status: string;
  kind: string;
  theme: string;
  country: string;
  headline: string;
  body: string;
  implication: string | null;
  replaces: string | null;
  edited: boolean;
  warnings: string[];
  /** Chart and sources, rendered on the server. */
  evidence: ReactNode;
}

/** One insight with the administrator's controls. */
export function InsightReview({ i, canDecide }: { i: ReviewInsight; canDecide: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ headline: string; body: string; implication: string } | null>(null);
  async function act(fn: () => Promise<InsightResult>) {
    setBusy(true);
    setError(null);
    const r = await fn().catch(() => ({ ok: false as const, error: "Couldn't reach the server." }));
    if (!r.ok) setError(r.error);
    setBusy(false);
    return r.ok;
  }
  return (
    <article className={`rounded-lg border bg-white p-5 ${i.warnings.length && i.status === "DRAFT" ? "border-amber-300" : "border-gray-200"}`}>
      <p className="text-xs text-brand-muted">
        <span className="font-mono">{i.ref}</span> · {i.country} · {i.theme}
        {i.kind === "GAP" && " · Evidence gap"}
        {i.replaces && ` · updates ${i.replaces}`}
        {i.edited && " · edited"}
      </p>
      {edit ? (
        <div className="mt-2 space-y-2">
          <input aria-label="Headline" value={edit.headline} onChange={(e) => setEdit({ ...edit, headline: e.target.value })} className={inputCls} maxLength={300} />
          <textarea aria-label="Explanation" value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} rows={6} className={`${inputCls} h-auto`} maxLength={4000} />
          <textarea aria-label="Why it matters" value={edit.implication} onChange={(e) => setEdit({ ...edit, implication: e.target.value })} rows={3} className={`${inputCls} h-auto`} maxLength={1500} />
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={async () => (await act(() => editInsight(i.id, edit))) && setEdit(null)} className={`${btnPrimary} h-8 px-3 text-xs`}>
              Save
            </button>
            <button type="button" onClick={() => setEdit(null)} className={`${btnSecondary} h-8 px-3 text-xs`}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          <h3 className="mt-1 text-base font-semibold leading-snug text-brand-navy">{i.headline}</h3>
          <p className="mt-2 whitespace-pre-wrap text-sm text-gray-800">{i.body}</p>
          {i.implication && (
            <p className="mt-2 text-sm text-gray-800">
              <strong className="text-brand-navy">Why it matters:</strong> {i.implication}
            </p>
          )}
        </>
      )}
      {i.warnings.length > 0 && (
        <ul className="mt-3 space-y-1 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {i.warnings.map((w) => (
            <li key={w}>⚠ {w}</li>
          ))}
        </ul>
      )}
      {i.evidence}
      {canDecide && !edit && (
        <div className="mt-4 flex flex-wrap gap-2">
          {i.status !== "PUBLISHED" && (
            <button type="button" disabled={busy} onClick={() => act(() => publishInsight(i.id))} className={`${btnPrimary} h-8 px-3 text-xs`}>
              Publish
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => setEdit({ headline: i.headline, body: i.body, implication: i.implication ?? "" })} className={`${btnSecondary} h-8 px-3 text-xs`}>
            Edit
          </button>
          {i.status === "PUBLISHED" ? (
            <button type="button" disabled={busy} onClick={() => act(() => setInsightStatus(i.id, "REJECTED"))} className={`${btnSecondary} h-8 px-3 text-xs`}>
              Remove from the public hub
            </button>
          ) : (
            i.status !== "REJECTED" && (
              <button type="button" disabled={busy} onClick={() => act(() => setInsightStatus(i.id, "REJECTED"))} className={`${btnSecondary} h-8 px-3 text-xs`}>
                Reject
              </button>
            )
          )}
        </div>
      )}
      {error && <p className="mt-2 text-xs text-red-700">{error}</p>}
    </article>
  );
}

export function PublishAll({ ids }: { ids: string[] }) {
  const [state, setState] = useState<string | null>(null);
  if (!ids.length) return null;
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        disabled={state === "busy"}
        onClick={async () => {
          setState("busy");
          const r = await publishClean(ids).catch(() => ({ ok: false as const, error: "Couldn't reach the server." }));
          setState(r.ok ? `${r.published} published.` : r.error);
        }}
        className={btnPrimary}
      >
        {state === "busy" ? "Publishing…" : `Publish all ${ids.length} without warnings`}
      </button>
      {state && state !== "busy" && <span className="text-xs text-brand-muted">{state}</span>}
    </div>
  );
}
