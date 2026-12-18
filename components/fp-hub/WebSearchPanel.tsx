"use client";

import Link from "next/link";
import { useState } from "react";
import { addFoundSource } from "@/lib/fp-hub/research-actions";
import { btnPrimary, btnSecondary, inputCls, textareaCls } from "./ui";

interface Source {
  url: string;
  title: string;
  publisher: string;
  year: string;
  docType: string;
  relevance: string;
  keyPoints: string[];
}

interface Result {
  overview: string;
  sources: Source[];
  removed: { title: string; url: string }[];
  searches: string[];
  inLibrary: Record<string, { id: string; ref: string }>;
}

type Added = { state: "adding" } | { state: "done"; id: string; ref: string; note: string } | { state: "error"; error: string };

const TEXT_NOTE: Record<string, string> = {
  OK: "text read",
  PARTIAL: "text partly read",
  NONE: "no readable text found",
  FAILED: "text couldn't be read from the link",
};

/** Searches the web for evidence and lets the user add chosen sources to the library. */
export default function WebSearchPanel({
  countries,
  base,
  docTypeLabels,
  initialRequest = "",
  initialCountryId = "",
}: {
  countries: { id: string; label: string; named: boolean }[];
  base: string;
  docTypeLabels: Record<string, string>;
  initialRequest?: string;
  initialCountryId?: string;
}) {
  const [request, setRequest] = useState(initialRequest);
  const [countryId, setCountryId] = useState(initialCountryId);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [added, setAdded] = useState<Record<string, Added>>({});
  const [lastRequest, setLastRequest] = useState("");

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setRunning(true);
    setError(null);
    setResult(null);
    setAdded({});
    try {
      const res = await fetch("/api/fp-hub/web-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request, countryId: countryId || null }),
      });
      const json = await res.json().catch(() => ({ error: "The server's reply couldn't be read." }));
      if (!res.ok) setError(json.error ?? `Search failed (${res.status}).`);
      else {
        setResult(json);
        setLastRequest(request);
      }
    } catch {
      setError("Connection lost. Try again.");
    }
    setRunning(false);
  }

  async function add(s: Source) {
    setAdded((a) => ({ ...a, [s.url]: { state: "adding" } }));
    try {
      const r = await addFoundSource({ url: s.url, title: s.title, publisher: s.publisher, year: s.year, docType: s.docType, countryId: countryId || null, request: lastRequest });
      setAdded((a) => ({
        ...a,
        [s.url]: r.ok ? { state: "done", id: r.id, ref: r.ref, note: r.existed ? "already in the library" : TEXT_NOTE[r.textStatus] ?? "" } : { state: "error", error: r.error },
      }));
    } catch {
      setAdded((a) => ({ ...a, [s.url]: { state: "error", error: "Couldn't add it. Try again." } }));
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={search} className="space-y-3">
        <label className="block text-sm font-semibold text-brand-navy">
          What evidence are you looking for?
          <textarea
            value={request}
            onChange={(e) => setRequest(e.target.value)}
            rows={3}
            required
            minLength={5}
            maxLength={1500}
            disabled={running}
            placeholder="e.g. Government family planning budget allocations and expenditure, 2020–2024, including contraceptive commodities"
            className={`${textareaCls} mt-1 font-normal`}
          />
        </label>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm font-semibold text-brand-navy">
            Country
            <select value={countryId} onChange={(e) => setCountryId(e.target.value)} disabled={running} className={`${inputCls} mt-1 block w-56 font-normal`}>
              <option value="">Any country / cross-country</option>
              {countries.map((c) => (
                <option key={c.id} value={c.id} disabled={!c.named}>
                  {c.label}
                  {c.named ? "" : " (name not confirmed)"}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={running || request.trim().length < 5} className={btnPrimary}>
            {running ? "Searching…" : "Search online"}
          </button>
        </div>
        <p className="text-xs text-brand-muted">
          Only what you type here (and the country name) is sent to the AI service, which searches the public web. Don&rsquo;t include confidential client information.
          A search takes one to three minutes.
        </p>
      </form>

      {running && <p className="text-sm text-brand-muted" aria-live="polite">Searching the web and reading results… this can take a few minutes.</p>}
      {error && <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {result && (
        <div className="space-y-4" aria-live="polite">
          {result.overview && <p className="text-sm text-gray-800">{result.overview}</p>}
          <p className="text-xs text-brand-muted">
            {result.sources.length} source{result.sources.length === 1 ? "" : "s"} found
            {result.searches.length ? ` from ${result.searches.length} web searches` : ""}. Descriptions and key points come from search results and are not validated:
            add a source to read its full text, then record evidence from it in the usual way.
          </p>
          {result.sources.length === 0 && <p className="text-sm">No suitable sources were found. Try different words, a different period, or a broader request.</p>}
          <ol className="space-y-3">
            {result.sources.map((s, i) => {
              const lib = result.inLibrary[s.url];
              const a = added[s.url];
              return (
                <li key={s.url} className="rounded border border-gray-200 bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-brand-navy">
                        {i + 1}. {s.title}
                      </p>
                      <p className="text-xs text-brand-muted">
                        {[s.publisher, s.year, docTypeLabels[s.docType] ?? s.docType].filter(Boolean).join(" · ")}
                      </p>
                      <a href={s.url} target="_blank" rel="noopener noreferrer" className="block truncate text-xs text-brand-teal hover:underline">
                        {s.url}
                      </a>
                    </div>
                    <div className="shrink-0 text-right">
                      {lib ? (
                        <Link href={`${base}/documents/${lib.id}`} className="text-xs font-semibold text-brand-teal hover:underline">
                          In library as {lib.ref} →
                        </Link>
                      ) : a?.state === "done" ? (
                        <span className="text-xs">
                          <Link href={`${base}/documents/${a.id}`} className="font-semibold text-brand-teal hover:underline">
                            Added as {a.ref} →
                          </Link>
                          {a.note && <span className="block text-brand-muted">{a.note}</span>}
                        </span>
                      ) : (
                        <button type="button" onClick={() => add(s)} disabled={a?.state === "adding"} className={`${btnSecondary} h-8 px-3 text-xs`}>
                          {a?.state === "adding" ? "Adding and reading…" : "Add to library"}
                        </button>
                      )}
                      {a?.state === "error" && <p className="mt-1 text-xs text-red-700">{a.error}</p>}
                    </div>
                  </div>
                  {s.relevance && <p className="mt-2 text-sm text-gray-800">{s.relevance}</p>}
                  {s.keyPoints.length > 0 && (
                    <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-gray-700">
                      {s.keyPoints.map((k, j) => (
                        <li key={j}>{k}</li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ol>
          {result.removed.length > 0 && (
            <details className="text-xs text-brand-muted">
              <summary className="cursor-pointer">
                {result.removed.length} suggested link{result.removed.length === 1 ? " was" : "s were"} removed because {result.removed.length === 1 ? "it wasn't" : "they weren't"} among the search
                results
              </summary>
              <ul className="mt-1 list-disc pl-5">
                {result.removed.map((r, i) => (
                  <li key={i}>
                    {r.title} ({r.url})
                  </li>
                ))}
              </ul>
            </details>
          )}
          {result.searches.length > 0 && (
            <details className="text-xs text-brand-muted">
              <summary className="cursor-pointer">Searches run</summary>
              <ul className="mt-1 list-disc pl-5">
                {result.searches.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
