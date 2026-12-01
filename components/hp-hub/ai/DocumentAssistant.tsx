"use client";

import { useState } from "react";
import { DeeperAnalysisCta } from "./AiAnswer";
import AiConversation from "./AiConversation";
import { useAiAccess, type AiQuota } from "./useAiAccess";

const chip =
  "inline-flex items-center min-h-10 py-2 px-4 text-left rounded-full border border-brand-navy/20 bg-white text-sm font-semibold text-brand-navy hover:border-brand-navy disabled:opacity-50";

/** "Ask AI about this document": summary, relationships, questions and follow-ups. */
export default function DocumentAssistant({
  slug,
  title,
  fullText,
  enabled,
  initialQuota = null,
}: {
  slug: string;
  title: string;
  fullText: boolean;
  enabled: boolean;
  initialQuota?: AiQuota | null;
}) {
  const access = useAiAccess(initialQuota);
  const [question, setQuestion] = useState("");

  return (
    <section aria-labelledby="ai-h" className="rounded-xl border border-gray-200 bg-brand-light/60 p-5 sm:p-6 space-y-4">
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
        <AiConversation
          access={access}
          contactTopic={`More questions or deeper analysis: “${title}”`}
          followUp={{ mode: "question", slug }}
          start={(ask, busy) => (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => ask({ label: "Summarise this document", body: { mode: "summary", slug }, waiting: "Reading the document…" })}
                  className={chip}
                >
                  Summarise this document
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    ask({
                      label: "How does this document relate to other documents in HP-Hub?",
                      body: { mode: "relations", slug },
                      waiting: "Comparing with other documents…",
                    })
                  }
                  className={chip}
                >
                  How does it relate to other documents?
                </button>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const q = question.trim();
                  if (q.length >= 3) ask({ label: q, body: { mode: "question", slug, question: q } });
                }}
                className="space-y-2"
              >
                <label htmlFor="ai-q" className="block text-sm font-semibold text-brand-navy">
                  Or ask your own question
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="ai-q"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    maxLength={600}
                    placeholder="e.g. What targets does it set for 2030?"
                    className="flex-1 h-11 rounded border border-gray-300 bg-white px-3 text-[15px] focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/15 outline-none"
                  />
                  <button type="submit" disabled={busy || question.trim().length < 3} className="h-11 px-5 rounded bg-brand-navy text-white font-semibold hover:bg-brand-navy/90 disabled:opacity-50">
                    Ask
                  </button>
                </div>
              </form>
            </div>
          )}
        />
      ) : (
        <p className="text-sm text-brand-muted">The AI assistant isn&rsquo;t available right now.</p>
      )}

      {!enabled && <DeeperAnalysisCta topic={`Deeper analysis of “${title}”`} />}
    </section>
  );
}
