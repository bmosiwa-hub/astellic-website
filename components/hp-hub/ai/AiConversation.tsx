"use client";

import { useRef, useState, type ReactNode } from "react";
import { AiAnswerText, AiDisclaimer, AiSourcesList, type AiSourceView } from "./AiAnswer";
import AiAccessGate, { AiFinePrint } from "./AiAccessGate";
import type { AiAccess, AiQuota } from "./useAiAccess";

interface Turn {
  q: string;
  answer: string;
  sources: AiSourceView[];
}

export interface AskOptions {
  /** Request body for the first question (mode, slug, country…). */
  body: Record<string, string | undefined>;
  /** What the visitor sees as their question (e.g. "Summarise this document"). */
  label: string;
  /** Status text while waiting. */
  waiting?: string;
}

const input =
  "flex-1 h-11 rounded border border-gray-300 bg-white px-3 text-[15px] focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/15 outline-none";
const primary = "h-11 px-5 rounded bg-brand-navy text-white font-semibold hover:bg-brand-navy/90 disabled:opacity-50";

/**
 * A short conversation with the HP-Hub assistant: the first question (asked
 * through `start`), its answer, then a follow-up box under each answer. Each
 * question uses one from the visitor's monthly allowance.
 */
export default function AiConversation({
  access,
  contactTopic,
  followUp,
  start,
}: {
  access: AiAccess;
  contactTopic: string;
  /** Request body for follow-up questions (the question and history are added). */
  followUp: Record<string, string | undefined>;
  /** The first-question controls; call `ask` to send. */
  start: (ask: (o: AskOptions) => void, busy: boolean) => ReactNode;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState<{ q: string; waiting: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [next, setNext] = useState("");
  const context = useRef<string[]>([]);

  async function send(q: string, body: Record<string, unknown>, waiting: string) {
    setPending({ q, waiting });
    setError(null);
    try {
      const res = await fetch("/api/hp-hub/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as {
        answer?: string;
        sources?: AiSourceView[];
        context?: string[];
        error?: string;
        quota?: AiQuota;
        quotaExhausted?: boolean;
        needsVerification?: boolean;
      };
      if (data.quota) access.setQuota(data.quota);
      if (data.quotaExhausted || data.needsVerification) return; // the gate below shows what to do
      if (!res.ok || !data.answer) {
        setError(data.error ?? "The assistant couldn't answer just now. Please try again.");
        return;
      }
      if (data.context?.length) context.current = data.context;
      setTurns((t) => [...t, { q, answer: data.answer!, sources: data.sources ?? [] }]);
      setNext("");
    } catch {
      setError("The assistant couldn't be reached. Check your connection and try again.");
    } finally {
      setPending(null);
    }
  }

  const ask = (o: AskOptions) => send(o.label, o.body, o.waiting ?? "Thinking…");

  const askFollowUp = () => {
    const q = next.trim();
    if (q.length < 3) return;
    send(
      q,
      {
        ...followUp,
        question: q,
        history: turns.map((t) => ({ q: t.q, a: t.answer })),
        context: context.current,
      },
      "Thinking…",
    );
  };

  const busy = !!pending;

  return (
    <div className="space-y-4">
      {turns.map((t, i) => (
        <div key={i} className="space-y-2">
          <p className="ml-auto w-fit max-w-[90%] rounded-lg bg-brand-navy text-white px-4 py-2 text-[15px]">{t.q}</p>
          <div className="rounded-lg bg-white border border-gray-200 p-4 sm:p-5 space-y-3">
            <AiAnswerText text={t.answer} sources={t.sources} />
            <AiSourcesList sources={t.sources} />
            {i === turns.length - 1 && <AiDisclaimer />}
          </div>
        </div>
      ))}

      <div aria-live="polite">
        {pending && (
          <div className="space-y-2">
            <p className="ml-auto w-fit max-w-[90%] rounded-lg bg-brand-navy/80 text-white px-4 py-2 text-[15px]">{pending.q}</p>
            <p className="flex items-center gap-2 text-sm text-brand-muted">
              <span className="inline-block w-4 h-4 rounded-full border-2 border-brand-teal border-t-transparent animate-spin" aria-hidden />
              {pending.waiting}
            </p>
          </div>
        )}
        {error && <p className="text-sm text-red-700">{error}</p>}
      </div>

      <AiAccessGate access={access} contactTopic={contactTopic}>
        {turns.length === 0 ? (
          start(ask, busy)
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              askFollowUp();
            }}
            className="space-y-2"
          >
            <label htmlFor="ai-followup" className="block text-sm font-semibold text-brand-navy">
              Ask a follow-up question
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="ai-followup"
                value={next}
                onChange={(e) => setNext(e.target.value)}
                maxLength={600}
                placeholder="e.g. What does it say about financing?"
                className={input}
              />
              <button type="submit" disabled={busy || next.trim().length < 3} className={primary}>
                Ask
              </button>
            </div>
          </form>
        )}
      </AiAccessGate>
      <AiFinePrint contactTopic={contactTopic} />
    </div>
  );
}
