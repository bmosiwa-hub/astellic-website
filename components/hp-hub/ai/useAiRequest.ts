"use client";

import { useRef, useState } from "react";
import type { AiSourceView } from "./AiAnswer";

export interface AiResult {
  answer: string;
  sources: AiSourceView[];
}

/** Sends a request to the HP-Hub AI route and tracks loading, result and error. */
export function useAiRequest() {
  const [loading, setLoading] = useState<string | null>(null);
  const [result, setResult] = useState<AiResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  async function run(label: string, body: Record<string, string | undefined>) {
    const id = ++seq.current;
    setLoading(label);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/hp-hub/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<AiResult> & { error?: string };
      if (id !== seq.current) return;
      if (!res.ok || !data.answer) setError(data.error ?? "The assistant couldn't answer just now. Please try again.");
      else setResult({ answer: data.answer, sources: data.sources ?? [] });
    } catch {
      if (id === seq.current) setError("The assistant couldn't be reached. Check your connection and try again.");
    } finally {
      if (id === seq.current) setLoading(null);
    }
  }

  return { loading, result, error, run };
}
