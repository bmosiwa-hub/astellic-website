"use client";

import { useEffect, useRef, useState } from "react";
import { DeeperAnalysisCta } from "./AiAnswer";
import AiConversation, { type AskOptions } from "./AiConversation";
import { useAiAccess, type AiQuota } from "./useAiAccess";

const EXAMPLES = [
  "What are the main priorities of Malawi's health sector strategic plan?",
  "Which documents set targets for HIV?",
  "How is primary health care financed?",
];

/** Ask questions across all documents in HP-Hub, with follow-ups. */
export default function HubAsk({
  countries,
  initialQuestion = "",
  initialCountry = "",
  enabled,
  initialQuota = null,
  compact = false,
}: {
  countries: { slug: string; name: string }[];
  initialQuestion?: string;
  initialCountry?: string;
  enabled: boolean;
  initialQuota?: AiQuota | null;
  /** Homepage version: no example questions or deeper-analysis box. */
  compact?: boolean;
}) {
  const access = useAiAccess(initialQuota);
  const [question, setQuestion] = useState(initialQuestion);
  const [country, setCountry] = useState(initialCountry);
  const askRef = useRef<((o: AskOptions) => void) | null>(null);
  const started = useRef(false);

  const first = (q: string): AskOptions => ({
    label: q.trim(),
    body: { mode: "hub", question: q.trim(), country: country || undefined },
    waiting: "Finding relevant documents and reading them…",
  });

  // A question passed in the link (e.g. from the homepage box) is asked once,
  // as soon as we know the visitor is verified and has questions left.
  const canAsk = !!access.quota?.verified && access.quota.remaining > 0;
  useEffect(() => {
    if (!started.current && enabled && canAsk && initialQuestion.trim().length >= 3 && askRef.current) {
      started.current = true;
      askRef.current(first(initialQuestion));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canAsk]);

  if (!enabled) {
    return (
      <div className="space-y-5">
        <p className="text-brand-muted">The AI assistant isn&rsquo;t available right now. You can still search and browse the documents.</p>
        <DeeperAnalysisCta topic="Deeper analysis of health policy evidence" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <AiConversation
        access={access}
        contactTopic={question.trim() ? `More questions: ${question.trim()}` : "More questions for HP-Hub"}
        followUp={{ mode: "hub", country: country || undefined }}
        start={(ask, busy) => {
          askRef.current = ask;
          return (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (question.trim().length >= 3) ask(first(question));
              }}
              className="space-y-3"
            >
              <label htmlFor="hub-q" className="block text-sm font-semibold text-brand-navy">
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
                    <select value={country} onChange={(e) => setCountry(e.target.value)} className="h-10 rounded border border-gray-300 bg-white px-2 text-sm">
                      <option value="">All countries</option>
                      {countries.map((c) => (
                        <option key={c.slug} value={c.slug}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <button type="submit" disabled={busy || question.trim().length < 3} className="h-11 px-6 rounded bg-brand-navy text-white font-semibold hover:bg-brand-navy/90 disabled:opacity-50">
                  Ask
                </button>
              </div>
              {!compact && <div className="flex flex-wrap gap-2 pt-1">
                {EXAMPLES.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setQuestion(ex);
                      ask(first(ex));
                    }}
                    className="text-left text-sm rounded-full border border-gray-300 bg-white px-3 py-1.5 text-brand-navy hover:border-brand-navy"
                  >
                    {ex}
                  </button>
                ))}
              </div>}
            </form>
          );
        }}
      />
      {!compact && <DeeperAnalysisCta topic={question.trim() ? `Deeper analysis: ${question.trim()}` : "Deeper analysis of health policy evidence"} />}
    </div>
  );
}
