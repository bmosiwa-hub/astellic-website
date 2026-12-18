"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

interface BatchResult {
  label: string;
  saved?: string[];
  suggested?: number;
  duplicates?: number;
  dropped?: { summary: string; reason: string }[];
  error?: string;
}

/**
 * Runs AI extraction batch by batch (one request each), so progress is visible
 * and a run can be stopped. Results go to the review queue as suggestions.
 */
export default function AiExtractPanel({ documentId, batches, reviewHref }: { documentId: string; batches: string[]; reviewHref: string }) {
  const router = useRouter();
  const [from, setFrom] = useState(0);
  const [to, setTo] = useState(Math.min(batches.length - 1, 9));
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<BatchResult[]>([]);
  const stop = useRef(false);

  async function run() {
    stop.current = false;
    setRunning(true);
    setResults([]);
    for (let i = from; i <= to; i++) {
      if (stop.current) break;
      let r: BatchResult;
      try {
        const res = await fetch("/api/fp-hub/ai-extract", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ documentId, batch: i }),
        });
        const json = await res.json().catch(() => ({ error: "The server's reply couldn't be read." }));
        r = res.ok ? { label: json.label, saved: json.saved, suggested: json.suggested, duplicates: json.duplicates, dropped: json.dropped } : { label: batches[i], error: json.error ?? `Failed (${res.status}).` };
        // Authorisation problems won't fix themselves on the next batch.
        if (res.status === 401 || res.status === 403) stop.current = true;
      } catch {
        r = { label: batches[i], error: "Connection lost. Try this batch again." };
      }
      setResults((prev) => [...prev, r]);
    }
    setRunning(false);
    router.refresh();
  }

  const saved = results.reduce((n, r) => n + (r.saved?.length ?? 0), 0);
  const dropped = results.reduce((n, r) => n + (r.dropped?.length ?? 0), 0);
  const sel = "h-9 rounded border border-gray-300 bg-white px-2 text-sm text-brand-navy";

  return (
    <div className="space-y-4">
      <p className="text-xs text-brand-muted">
        The document&rsquo;s text is sent to the AI service in batches ({batches.length} in this document). Its suggestions are checked against the text: anything
        whose quote isn&rsquo;t found word for word is discarded, and amounts, scales or currencies the text doesn&rsquo;t state are left empty. What remains goes to
        the review queue. Nothing is used until a reviewer approves it.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs font-semibold text-brand-navy">
          From
          <select value={from} disabled={running} onChange={(e) => setFrom(Math.min(Number(e.target.value), to))} className={`${sel} block mt-1`}>
            {batches.map((b, i) => (
              <option key={i} value={i}>
                {i + 1}. {b}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-brand-navy">
          To
          <select value={to} disabled={running} onChange={(e) => setTo(Math.max(Number(e.target.value), from))} className={`${sel} block mt-1`}>
            {batches.map((b, i) => (
              <option key={i} value={i}>
                {i + 1}. {b}
              </option>
            ))}
          </select>
        </label>
        {running ? (
          <button type="button" onClick={() => (stop.current = true)} className="h-9 px-4 rounded border border-gray-300 bg-white text-sm font-semibold text-red-700">
            Stop after this batch
          </button>
        ) : (
          <button type="button" onClick={run} className="h-9 px-4 rounded bg-brand-navy text-white text-sm font-semibold">
            Run AI extraction ({to - from + 1} batch{to === from ? "" : "es"})
          </button>
        )}
      </div>

      {results.length > 0 && (
        <div className="space-y-2" aria-live="polite">
          {results.map((r, i) => (
            <div key={i} className={`text-sm rounded border px-3 py-2 ${r.error ? "border-red-200 bg-red-50" : "border-gray-200"}`}>
              <p className="font-semibold text-brand-navy">{r.label}</p>
              {r.error ? (
                <p className="text-red-700">{r.error}</p>
              ) : (
                <p className="text-xs text-gray-700">
                  {r.suggested} suggested · {r.saved?.length ?? 0} saved for review{r.saved?.length ? ` (${r.saved.join(", ")})` : ""}
                  {r.duplicates ? ` · ${r.duplicates} already recorded` : ""}
                  {r.dropped?.length ? ` · ${r.dropped.length} discarded` : ""}
                </p>
              )}
              {!!r.dropped?.length && (
                <details className="mt-1">
                  <summary className="text-xs text-brand-teal cursor-pointer">Why discarded</summary>
                  <ul className="mt-1 space-y-0.5 text-xs text-brand-muted list-disc pl-4">
                    {r.dropped.map((d, j) => (
                      <li key={j}>
                        “{d.summary}”: {d.reason}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          ))}
          {running && <p className="text-xs text-brand-muted">Working… each batch can take a minute.</p>}
          {!running && (
            <p className="text-sm">
              {saved} suggestion{saved === 1 ? "" : "s"} saved, {dropped} discarded.{" "}
              {saved > 0 && (
                <Link href={reviewHref} className="font-semibold text-brand-teal hover:underline">
                  Review them →
                </Link>
              )}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
