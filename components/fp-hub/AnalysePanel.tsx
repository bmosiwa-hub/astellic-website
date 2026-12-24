"use client";

import { useRouter } from "next/navigation";
import { startTransition, useState } from "react";
import { btnSecondary } from "./ui";

export interface ScopeRow {
  countryId: string | null;
  name: string;
  vetted: number;
  unreadable: number;
  waiting: number;
  running: boolean;
  lastFinished: string | null;
  lastError: string | null;
}

/** Runs the analysis for a country (or global) on demand. */
export default function AnalysePanel({ scopes, canRun }: { scopes: ScopeRow[]; canRun: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Record<string, { ok: boolean; text: string }>>({});
  async function run(s: ScopeRow) {
    const key = s.countryId ?? "global";
    setBusy(key);
    setMsg((m) => ({ ...m, [key]: { ok: true, text: "" } }));
    let out: { ok: boolean; text: string };
    try {
      const res = await fetch("/api/fp-hub/insights/analyse", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ countryId: s.countryId }) });
      const j = await res.json().catch(() => ({ error: "The analysis took too long or the reply couldn't be read. Reload the page to check." }));
      out = res.ok ? { ok: true, text: `${j.added} draft ${j.added === 1 ? "summary" : "summaries"} from ${j.docs} document${j.docs === 1 ? "" : "s"}${j.dropped ? `; ${j.dropped} discarded as unsupported` : ""}.` } : { ok: false, text: j.error };
    } catch {
      out = { ok: false, text: "Connection lost. Reload the page to check." };
    }
    setMsg((m) => ({ ...m, [key]: out }));
    setBusy(null);
    startTransition(() => router.refresh());
  }
  return (
    <ul className="divide-y divide-gray-100">
      {scopes.map((s) => {
        const key = s.countryId ?? "global";
        return (
          <li key={key} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div>
              <p className="text-sm font-semibold text-brand-navy">{s.name}</p>
              <p className="text-xs text-brand-muted">
                {s.vetted} vetted document{s.vetted === 1 ? "" : "s"}
                {s.waiting > 0 && s.lastFinished ? ` · ${s.waiting} not analysed yet` : ""}
                {s.lastFinished ? ` · last analysed ${s.lastFinished}` : " · never analysed"}
              </p>
              {s.unreadable > 0 && (
                <p className="text-xs text-amber-800">
                  {s.unreadable} more couldn&rsquo;t be read online, so {s.unreadable === 1 ? "it isn't" : "they aren't"} analysed. Upload a copy under Upload evidence to include {s.unreadable === 1 ? "it" : "them"}.
                </p>
              )}
              <p aria-live="polite" className={`text-xs ${msg[key]?.ok === false ? "text-red-700" : "text-green-800"}`}>
                {msg[key]?.text}
              </p>
              {!msg[key] && s.lastError && <p className="text-xs text-red-700">Last analysis failed: {s.lastError}</p>}
            </div>
            {canRun && (
              <button type="button" disabled={busy !== null || s.running || s.vetted === 0} onClick={() => run(s)} className={`${btnSecondary} h-8 px-3 text-xs disabled:opacity-50`}>
                {busy === key ? "Analysing… (1–4 minutes)" : s.running ? "Analysis running" : "Analyse now"}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
