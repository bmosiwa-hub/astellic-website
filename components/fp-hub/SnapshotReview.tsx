"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { SNAPSHOT_TOPICS, type SnapshotContent } from "@/lib/fp-hub/snapshot";
import { editSnapshot, publishSnapshot, rejectSnapshot, type SnapshotEdit, type SnapshotResult } from "@/lib/fp-hub/snapshot-actions";
import { btnPrimary, btnSecondary, inputCls } from "./ui";

interface Props {
  id: string;
  status: string;
  title: string;
  updatedAt: string;
  content: SnapshotContent;
  warnings: string[];
  canDecide: boolean;
  /** The snapshot as readers will see it, rendered on the server. */
  children: ReactNode;
}

const start = (title: string, c: SnapshotContent): SnapshotEdit => ({
  title,
  bottomLine: c.bottomLine,
  figures: c.figures.map((f, i) => ({ i, label: f.label, period: f.period })),
  sections: c.sections.map((s, i) => ({ i, headline: s.headline, text: s.text })),
  comparison: c.comparison && { title: c.comparison.title, note: c.comparison.note },
  considerations: c.considerations.map((x, i) => ({ i, text: x.text })),
  gaps: c.gaps,
});

export default function SnapshotReview({ id, status, title, updatedAt, content, warnings, canDecide, children }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [e, setE] = useState<SnapshotEdit | null>(null);

  async function act(fn: () => Promise<SnapshotResult>) {
    setBusy(true);
    setError(null);
    const r = await fn().catch(() => ({ ok: false as const, error: "Couldn't reach the server." }));
    if (r.ok) router.refresh();
    else setError(r.error);
    setBusy(false);
    return r.ok;
  }

  const area = `${inputCls} h-auto py-2`;
  const remove = (what: string, go: () => void) => (
    <button type="button" onClick={go} aria-label={`Remove ${what}`} className="shrink-0 text-xs font-semibold text-red-700 hover:underline">
      Remove
    </button>
  );
  const legend = "text-sm font-semibold text-brand-navy";

  return (
    <div className="space-y-6">
      {warnings.length > 0 && status !== "REJECTED" && (
        <ul className="space-y-1 rounded border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {warnings.map((w) => (
            <li key={w}>⚠ {w}</li>
          ))}
        </ul>
      )}
      {canDecide && status !== "SUPERSEDED" && !e && (
        <div className="flex flex-wrap items-center gap-2">
          {status !== "PUBLISHED" && (
            <button type="button" disabled={busy} onClick={() => act(() => publishSnapshot(id))} className={btnPrimary}>
              Publish
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => setE(start(title, content))} className={btnSecondary}>
            Edit
          </button>
          {status !== "REJECTED" && (
            <button type="button" disabled={busy} onClick={() => act(() => rejectSnapshot(id))} className={btnSecondary}>
              {status === "PUBLISHED" ? "Remove from the public hub" : "Reject"}
            </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {!e ? (
        children
      ) : (
        <form
          className="max-w-3xl space-y-6"
          onSubmit={async (ev) => {
            ev.preventDefault();
            if (await act(() => editSnapshot(id, updatedAt, e))) setE(null);
          }}
        >
          <p className="text-sm text-brand-muted">
            Values and quotes come from the sources, so they can&rsquo;t be changed, only removed.
            {status === "PUBLISHED" && " This insight is published: saved changes appear on the public hub at once."}
          </p>
          <label className="block">
            <span className={legend}>Title</span>
            <input value={e.title} onChange={(x) => setE({ ...e, title: x.target.value })} className={inputCls} maxLength={300} />
          </label>
          <label className="block">
            <span className={legend}>Main message</span>
            <textarea value={e.bottomLine} onChange={(x) => setE({ ...e, bottomLine: x.target.value })} rows={5} className={area} maxLength={1500} />
          </label>
          {e.figures.length > 0 && (
            <fieldset className="space-y-2">
              <legend className={legend}>Key figures</legend>
              {e.figures.map((f, n) => {
                const set = (p: Partial<typeof f>) => setE({ ...e, figures: e.figures.map((y, k) => (k === n ? { ...y, ...p } : y)) });
                return (
                  <div key={f.i} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                    <span className="w-32 shrink-0 text-sm font-semibold text-brand-navy">{content.figures[f.i].value}</span>
                    <input aria-label={`What ${content.figures[f.i].value} measures`} value={f.label} onChange={(x) => set({ label: x.target.value })} className={inputCls} maxLength={160} />
                    <input aria-label={`Period for ${content.figures[f.i].value}`} value={f.period} onChange={(x) => set({ period: x.target.value })} className={`${inputCls} sm:max-w-36`} maxLength={60} />
                    {remove(`figure ${content.figures[f.i].value}`, () => setE({ ...e, figures: e.figures.filter((_, k) => k !== n) }))}
                  </div>
                );
              })}
            </fieldset>
          )}
          {e.sections.map((s, n) => {
            const topic = SNAPSHOT_TOPICS[content.sections[s.i].topic] ?? "Section";
            const set = (p: Partial<typeof s>) => setE({ ...e, sections: e.sections.map((y, k) => (k === n ? { ...y, ...p } : y)) });
            return (
              <fieldset key={s.i} className="space-y-2">
                <legend className={legend}>{topic}</legend>
                <input aria-label={`${topic}: heading`} value={s.headline} onChange={(x) => set({ headline: x.target.value })} className={inputCls} maxLength={300} />
                <textarea aria-label={`${topic}: text`} value={s.text} onChange={(x) => set({ text: x.target.value })} rows={6} className={area} maxLength={3000} />
                {remove(`section ${topic}`, () => setE({ ...e, sections: e.sections.filter((_, k) => k !== n) }))}
              </fieldset>
            );
          })}
          {e.comparison && (
            <fieldset className="space-y-2">
              <legend className={legend}>Comparison table</legend>
              <input aria-label="Table title" value={e.comparison.title} onChange={(x) => setE({ ...e, comparison: { ...e.comparison!, title: x.target.value } })} className={inputCls} maxLength={200} />
              <textarea aria-label="Table note" value={e.comparison.note} onChange={(x) => setE({ ...e, comparison: { ...e.comparison!, note: x.target.value } })} rows={3} className={area} maxLength={600} />
              {remove("comparison table", () => setE({ ...e, comparison: null }))}
            </fieldset>
          )}
          {e.considerations.length > 0 && (
            <fieldset className="space-y-2">
              <legend className={legend}>Points for decision</legend>
              {e.considerations.map((c, n) => (
                <div key={c.i} className="flex items-start gap-2">
                  <textarea aria-label={`Point ${n + 1}`} value={c.text} onChange={(x) => setE({ ...e, considerations: e.considerations.map((y, k) => (k === n ? { ...y, text: x.target.value } : y)) })} rows={3} className={area} maxLength={800} />
                  {remove(`point ${n + 1}`, () => setE({ ...e, considerations: e.considerations.filter((_, k) => k !== n) }))}
                </div>
              ))}
            </fieldset>
          )}
          <label className="block">
            <span className={legend}>What the evidence doesn&rsquo;t show (one per line)</span>
            <textarea value={e.gaps.join("\n")} onChange={(x) => setE({ ...e, gaps: x.target.value.split("\n") })} rows={5} className={area} />
          </label>
          {error && <p className="text-sm text-red-700">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className={btnPrimary}>
              {busy ? "Saving…" : "Save"}
            </button>
            <button type="button" onClick={() => setE(null)} className={btnSecondary}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
