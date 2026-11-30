"use client";

import { useEffect, useRef, useState } from "react";
import {
  AiAnswerText,
  AiDisclaimer,
  AiSourcesList,
  DeeperAnalysisCta,
} from "./AiAnswer";
import AiAccessGate, { AiFinePrint } from "./AiAccessGate";
import { useAiAccess } from "./useAiAccess";
import { useAiRequest } from "./useAiRequest";

const EXAMPLES = [
  "What are the main priorities of Malawi's health sector strategic plan?",
  "Which documents set targets for HIV?",
  "How is primary health care financed?",
];

/** Ask a question across all documents in HP-Hub. */
export default function HubAsk({
  countries,
  initialQuestion = "",
  initialCountry = "",
  enabled,
}: {
  countries: { slug: string; name: string }[];
  initialQuestion?: string;
  initialCountry?: string;
  enabled: boolean;
}) {
  const access = useAiAccess();
  const { loading, result, error, run } = useAiRequest(access.setQuota);
  const [question, setQuestion] = useState(initialQuestion);
  const [country, setCountry] = useState(initialCountry);
  const started = useRef(false);

  const submit = (q: string, c: string) => {
    if (q.trim().length < 3) return;
    const url = new URL(window.location.href);
    url.searchParams.set("q", q.trim());
    if (c) url.searchParams.set("country", c);
    else url.searchParams.delete("country");
    window.history.replaceState(null, "", url);
    run("hub", { mode: "hub", question: q.trim(), country: c || undefined });
  };

  // A question passed in the link (e.g. from the homepage box) is asked once,
  // as soon as we know the visitor is verified and has questions left.
  const canAsk = !!access.quota?.verified && access.quota.remaining > 0;
  useEffect(() => {
    if (
      !started.current &&
      enabled &&
      canAsk &&
      initialQuestion.trim().length >= 3
    ) {
      started.current = true;
      run("hub", {
        mode: "hub",
        question: initialQuestion.trim(),
        country: initialCountry || undefined,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canAsk]);

  return (
    <div className="space-y-5">
      {enabled ? (
        <>
          <AiAccessGate
            access={access}
            contactTopic={
              question.trim()
                ? `More questions: ${question.trim()}`
                : "More questions for HP-Hub"
            }
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submit(question, country);
              }}
              className="space-y-3"
            >
              <label
                htmlFor="hub-q"
                className="block text-sm font-semibold text-brand-navy"
              >
                Your question
              </label>
              <textarea
                id="hub-q"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                rows={3}
                maxLength={600}
                placeholder="e.g. What does Malawi's policy say about community health workers?"
                className="w-full rounded border border-gray-300 bg-white px-3 py-2.5 text-[15px] focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/15 outline-none resize-y"
              />
              <div className="flex flex-wrap items-center gap-3">
                {countries.length > 1 && (
                  <label className="flex items-center gap-2 text-sm text-brand-navy">
                    Country
                    <select
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="h-10 rounded border border-gray-300 bg-white px-2 text-sm"
                    >
                      <option value="">All countries</option>
                      {countries.map((c) => (
                        <option key={c.slug} value={c.slug}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <button
                  type="submit"
                  disabled={!!loading || question.trim().length < 3}
                  className="h-11 px-6 rounded bg-brand-navy text-white font-semibold hover:bg-brand-navy/90 disabled:opacity-50"
                >
                  {loading ? "Searching the documents…" : "Ask"}
                </button>
              </div>
              {!result && !loading && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {EXAMPLES.map((ex) => (
                    <button
                      key={ex}
                      type="button"
                      onClick={() => {
                        setQuestion(ex);
                        submit(ex, country);
                      }}
                      className="text-left text-sm rounded-full border border-gray-300 bg-white px-3 py-1.5 text-brand-navy hover:border-brand-navy"
                    >
                      {ex}
                    </button>
                  ))}
                </div>
              )}
            </form>
          </AiAccessGate>
          <AiFinePrint />
        </>
      ) : (
        <p className="text-brand-muted">
          The AI assistant isn&rsquo;t available right now. You can still search
          and browse the documents.
        </p>
      )}

      <div aria-live="polite">
        {loading && (
          <p className="flex items-center gap-2 text-sm text-brand-muted">
            <span
              className="inline-block w-4 h-4 rounded-full border-2 border-brand-teal border-t-transparent animate-spin"
              aria-hidden
            />
            Finding relevant documents and reading them…
          </p>
        )}
        {error && <p className="text-sm text-red-700">{error}</p>}
        {result && (
          <div className="rounded-lg bg-white border border-gray-200 p-4 sm:p-5 space-y-3">
            <AiAnswerText text={result.answer} sources={result.sources} />
            <AiSourcesList sources={result.sources} />
            <AiDisclaimer />
          </div>
        )}
      </div>

      <DeeperAnalysisCta
        topic={
          question.trim()
            ? `Deeper analysis: ${question.trim()}`
            : "Deeper analysis of health policy evidence"
        }
      />
    </div>
  );
}
