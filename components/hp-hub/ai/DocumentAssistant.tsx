"use client";

import { useState } from "react";
import {
  AiAnswerText,
  AiDisclaimer,
  AiSourcesList,
  DeeperAnalysisCta,
} from "./AiAnswer";
import AiAccessGate, { AiFinePrint } from "./AiAccessGate";
import { useAiAccess } from "./useAiAccess";
import { useAiRequest } from "./useAiRequest";

const chip =
  "inline-flex items-center min-h-10 py-2 px-4 text-left rounded-full border border-brand-navy/20 bg-white text-sm font-semibold text-brand-navy hover:border-brand-navy disabled:opacity-50";

/** "Ask AI about this document": summary, relationships and free questions. */
export default function DocumentAssistant({
  slug,
  title,
  fullText,
  enabled,
}: {
  slug: string;
  title: string;
  fullText: boolean;
  enabled: boolean;
}) {
  const access = useAiAccess();
  const { loading, result, error, run } = useAiRequest(access.setQuota);
  const [question, setQuestion] = useState("");

  return (
    <section
      aria-labelledby="ai-h"
      className="rounded-xl border border-gray-200 bg-brand-light/60 p-5 sm:p-6 space-y-4"
    >
      <div>
        <h2 id="ai-h" className="text-xl font-bold text-brand-navy">
          Ask AI about this document
        </h2>
        <p className="text-sm text-brand-muted mt-1">
          {fullText
            ? "Get a quick summary, see how it connects to other documents in HP-Hub, or ask your own question."
            : "The assistant works from this record's catalogue details (the full text isn't available to it)."}
        </p>
      </div>

      {enabled ? (
        <>
          <AiAccessGate
            access={access}
            contactTopic={`More questions about “${title}”`}
          >
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!!loading}
                onClick={() => run("summary", { mode: "summary", slug })}
                className={chip}
              >
                Summarise this document
              </button>
              <button
                type="button"
                disabled={!!loading}
                onClick={() => run("relations", { mode: "relations", slug })}
                className={chip}
              >
                How does it relate to other documents?
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (question.trim().length >= 3)
                  run("question", { mode: "question", slug, question });
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <label htmlFor="ai-q" className="sr-only">
                Your question about this document
              </label>
              <input
                id="ai-q"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                maxLength={600}
                placeholder="e.g. What targets does it set for 2030?"
                className="flex-1 h-11 rounded border border-gray-300 bg-white px-3 text-[15px] focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/15 outline-none"
              />
              <button
                type="submit"
                disabled={!!loading || question.trim().length < 3}
                className="h-11 px-5 rounded bg-brand-navy text-white font-semibold hover:bg-brand-navy/90 disabled:opacity-50"
              >
                Ask
              </button>
            </form>
          </AiAccessGate>
          <AiFinePrint />

          <div aria-live="polite">
            {loading && (
              <p className="flex items-center gap-2 text-sm text-brand-muted">
                <span
                  className="inline-block w-4 h-4 rounded-full border-2 border-brand-teal border-t-transparent animate-spin"
                  aria-hidden
                />
                {loading === "summary"
                  ? "Reading the document…"
                  : loading === "relations"
                    ? "Comparing with other documents…"
                    : "Thinking…"}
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
        </>
      ) : (
        <p className="text-sm text-brand-muted">
          The AI assistant isn&rsquo;t available right now.
        </p>
      )}

      <DeeperAnalysisCta topic={`Deeper analysis of “${title}”`} />
    </section>
  );
}
