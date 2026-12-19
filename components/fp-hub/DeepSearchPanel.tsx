"use client";

import { useRouter } from "next/navigation";
import { startTransition, useRef, useState } from "react";
import { btnPrimary, btnSecondary } from "./ui";

interface Task {
  key: string;
  label: string;
  status: "PENDING" | "DONE" | "FAILED";
  found?: number;
  added?: number;
  error?: string;
}

/**
 * Starts a deep search now (instead of waiting for Monday) and runs its
 * searches one by one, so progress is visible. Leaving the page pauses it;
 * "Continue" picks up the remaining searches.
 */
export default function DeepSearchPanel({ resume }: { resume: { id: string; tasks: Task[] } | null }) {
  const router = useRouter();
  const [run, setRun] = useState<{ id: string; tasks: Task[] } | null>(resume);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stop = useRef(false);

  async function go(existing: { id: string; tasks: Task[] } | null) {
    setError(null);
    setRunning(true);
    stop.current = false;
    let current = existing;
    if (!current) {
      const res = await fetch("/api/fp-hub/discovery/start", { method: "POST" });
      const json = await res.json().catch(() => ({ error: "The server's reply couldn't be read." }));
      if (!res.ok) {
        setError(json.error ?? "Couldn't start the search.");
        setRunning(false);
        return;
      }
      current = json as { id: string; tasks: Task[] };
      setRun(current);
    }
    for (const t of current.tasks) {
      if (stop.current) break;
      if (t.status === "DONE") continue;
      setRun((r) => r && { ...r, tasks: r.tasks.map((x) => (x.key === t.key ? { ...x, status: "PENDING", error: "running" } : x)) });
      let result: Task;
      try {
        const res = await fetch("/api/fp-hub/discovery/task", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ runId: current.id, key: t.key }) });
        const json = await res.json().catch(() => ({ error: "The server's reply couldn't be read." }));
        result = res.ok ? json : { ...t, status: "FAILED", error: json.error ?? `Failed (${res.status}).` };
        if (res.status === 401 || res.status === 403) stop.current = true;
      } catch {
        result = { ...t, status: "FAILED", error: "Connection lost." };
      }
      setRun((r) => r && { ...r, tasks: r.tasks.map((x) => (x.key === t.key ? result : x)) });
      startTransition(() => router.refresh());
    }
    setRunning(false);
    startTransition(() => router.refresh());
  }

  const done = run?.tasks.filter((t) => t.status === "DONE").length ?? 0;
  const added = run?.tasks.reduce((n, t) => n + (t.added ?? 0), 0) ?? 0;
  const left = run ? run.tasks.filter((t) => t.status !== "DONE").length : 0;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        {!running && (
          <button type="button" onClick={() => go(null)} className={btnPrimary}>
            Run deep search now
          </button>
        )}
        {!running && run && left > 0 && (
          <button type="button" onClick={() => go(run)} className={btnSecondary}>
            Continue the last deep search ({left} search{left === 1 ? "" : "es"} left)
          </button>
        )}
        {running && (
          <button type="button" onClick={() => (stop.current = true)} className={btnSecondary}>
            Stop after this search
          </button>
        )}
        <p className="text-xs text-brand-muted">
          Runs the same targeted searches as the Monday search, now. Each takes one to three minutes; keep this page open. New documents appear below as each search finishes.
        </p>
      </div>
      {error && <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {run && (
        <div aria-live="polite">
          <p className="text-sm font-semibold text-brand-navy">
            {done} of {run.tasks.length} searches done · {added} new document{added === 1 ? "" : "s"} added to the list
          </p>
          <ul className="mt-2 grid gap-1 sm:grid-cols-2 text-xs">
            {run.tasks.map((t) => (
              <li key={t.key} className="flex items-baseline gap-2">
                <span className={t.status === "DONE" ? "text-green-700" : t.status === "FAILED" ? "text-red-700" : t.error === "running" ? "text-brand-teal" : "text-gray-400"}>
                  {t.status === "DONE" ? "✓" : t.status === "FAILED" ? "✗" : t.error === "running" ? "…" : "○"}
                </span>
                <span className="text-gray-800">
                  {t.label}
                  {t.status === "DONE" && <span className="text-brand-muted"> · {t.added ?? 0} new</span>}
                  {t.status === "FAILED" && <span className="text-red-700"> · {t.error}</span>}
                  {t.error === "running" && <span className="text-brand-teal"> · searching…</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
