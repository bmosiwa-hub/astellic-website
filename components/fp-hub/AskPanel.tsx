"use client";

import Link from "next/link";
import { useState } from "react";
import { btnPrimary, inputCls, textareaCls } from "./ui";

interface Source {
  ref: string;
  locator: string;
  quote: string;
  verified: boolean;
  problem: string | null;
  status: string | null;
  targetId: string | null;
  kind: "document" | "entry" | "unknown";
}

interface Answer {
  paragraphs: { text: string; sources: Source[] }[];
  gaps: string[];
  suggestedSearches: string[];
  withheld: { ref: string; title: string }[];
  noText: { ref: string; title: string }[];
  usedDocs: number;
  usedEntries: number;
}

interface Turn {
  question: string;
  answer?: Answer;
  error?: string;
}

/** Questions about the evidence library, answered with checked quotes. */
export default function AskPanel({
  countries,
  base,
  statusLabels,
  initialCountryId = "",
}: {
  countries: { id: string; label: string }[];
  base: string;
  statusLabels: Record<string, string>;
  initialCountryId?: string;
}) {
  const [question, setQuestion] = useState("");
  const [countryId, setCountryId] = useState(initialCountryId);
  const [running, setRunning] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    const q = question.trim();
    setRunning(true);
    let turn: Turn;
    try {
      const res = await fetch("/api/fp-hub/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, countryId: countryId || null }),
      });
      const json = await res.json().catch(() => ({ error: "The server's reply couldn't be read." }));
      turn = res.ok ? { question: q, answer: json } : { question: q, error: json.error ?? `Failed (${res.status}).` };
    } catch {
      turn = { question: q, error: "Connection lost. Try again." };
    }
    setTurns((t) => [turn, ...t]);
    if (!turn.error) setQuestion("");
    setRunning(false);
  }

  const href = (s: Source) => (s.targetId ? `${base}/${s.kind === "entry" ? "evidence" : "documents"}/${s.targetId}` : null);

  return (
    <div className="space-y-6">
      <form onSubmit={ask} className="space-y-3">
        <label className="block text-sm font-semibold text-brand-navy">
          Your question
          <textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            rows={3}
            required
            minLength={5}
            maxLength={2000}
            disabled={running}
            placeholder="e.g. What did the government allocate to family planning in FY2019/20, and how much was released?"
            className={`${textareaCls} mt-1 font-normal`}
          />
        </label>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm font-semibold text-brand-navy">
            Evidence from
            <select value={countryId} onChange={(e) => setCountryId(e.target.value)} disabled={running} className={`${inputCls} mt-1 block w-56 font-normal`}>
              <option value="">All my countries</option>
              {countries.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={running || question.trim().length < 5} className={btnPrimary}>
            {running ? "Reading the evidence…" : "Ask"}
          </button>
        </div>
        <p className="text-xs text-brand-muted">
          Answers use only documents in the library (and cross-country ones) that may be sent to the AI service: public documents, and confidential ones whose
          client authorisation is recorded. Every quote in an answer is checked against the source. Answers are a reading aid, not validated data.
        </p>
      </form>

      {running && <p className="text-sm text-brand-muted" aria-live="polite">Reading the evidence… this can take a minute or two.</p>}

      <div className="space-y-6" aria-live="polite">
        {turns.map((t, i) => (
          <article key={turns.length - i} className="rounded border border-gray-200 bg-white p-5 space-y-4">
            <h2 className="font-semibold text-brand-navy">{t.question}</h2>
            {t.error && <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{t.error}</p>}
            {t.answer && (
              <>
                {t.answer.paragraphs.length === 0 && <p className="text-sm">The library material doesn&rsquo;t answer this question.</p>}
                {t.answer.paragraphs.map((p, j) => (
                  <div key={j} className="space-y-1.5">
                    <p className="text-sm leading-relaxed text-gray-900 whitespace-pre-line">{p.text}</p>
                    {p.sources.length > 0 && (
                      <ul className="space-y-1">
                        {p.sources.map((s, k) => {
                          const h = href(s);
                          return (
                            <li key={k} className={`rounded border px-2.5 py-1.5 text-xs ${s.verified ? "border-gray-200 bg-gray-50" : "border-amber-300 bg-amber-50"}`}>
                              <span className="font-semibold text-brand-navy">
                                {h ? (
                                  <Link href={h} className="text-brand-teal hover:underline">
                                    {s.ref}
                                  </Link>
                                ) : (
                                  s.ref
                                )}
                                {s.locator ? `, ${s.locator}` : ""}
                              </span>
                              {s.status && <span className="ml-2 text-brand-muted">({statusLabels[s.status] ?? s.status})</span>}
                              {!s.verified && <span className="ml-2 font-semibold text-amber-800">Not verified: {s.problem}</span>}
                              {s.verified && s.problem && <span className="ml-2 text-brand-muted">{s.problem}</span>}
                              {s.quote && <span className="mt-0.5 block text-gray-700">“{s.quote}”</span>}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    {p.sources.length === 0 && <p className="text-xs font-semibold text-amber-800">No source given for this paragraph: treat it with caution.</p>}
                  </div>
                ))}
                {t.answer.gaps.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-brand-muted">Not in the library</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-gray-800">
                      {t.answer.gaps.map((g, j) => (
                        <li key={j}>{g}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {t.answer.suggestedSearches.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-brand-muted">Search online for</p>
                    <ul className="mt-1 space-y-0.5 text-sm">
                      {t.answer.suggestedSearches.map((q, j) => (
                        <li key={j}>
                          <Link href={`${base}/search?q=${encodeURIComponent(q)}${countryId ? `&country=${countryId}` : ""}`} className="text-brand-teal hover:underline">
                            {q} →
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <p className="text-xs text-brand-muted">
                  Read {t.answer.usedDocs} document{t.answer.usedDocs === 1 ? "" : "s"} and {t.answer.usedEntries} evidence entr{t.answer.usedEntries === 1 ? "y" : "ies"}.
                  {t.answer.withheld.length > 0 &&
                    ` ${t.answer.withheld.length} confidential document${t.answer.withheld.length === 1 ? " was" : "s were"} not used (no client authorisation for AI): ${t.answer.withheld.map((d) => d.ref).join(", ")}.`}
                  {t.answer.noText.length > 0 && ` ${t.answer.noText.length} without readable text: ${t.answer.noText.map((d) => d.ref).join(", ")}.`}
                </p>
              </>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}
