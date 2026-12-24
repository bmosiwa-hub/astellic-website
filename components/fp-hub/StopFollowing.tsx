"use client";

import { useState, useTransition } from "react";
import { stopFollowing } from "@/lib/fp-hub/assistant-actions";

export default function StopFollowing({ level, area }: { level: string; area: string }) {
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={busy}
        aria-label={`Stop updating ${area}`}
        className="text-xs text-brand-teal hover:underline disabled:opacity-50"
        onClick={() =>
          start(async () => {
            const r = await stopFollowing(level, area).catch(() => ({ ok: false as const, error: "Couldn't reach the server." }));
            setError(r.ok ? null : r.error);
          })
        }
      >
        {busy ? "Stopping…" : "Stop updating"}
      </button>
      {error && (
        <span role="alert" className="text-xs text-red-700">
          {error}
        </span>
      )}
    </>
  );
}
