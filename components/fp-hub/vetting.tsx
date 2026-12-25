"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { DecisionResult } from "@/lib/fp-hub/discovery-actions";

export interface Note {
  text: string;
  action?: ReactNode;
}

/** Hides a decided item at once and saves behind the scenes. If saving fails, it comes back with the reason. */
export function useVetting() {
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [note, setNote] = useState<Note | null>(null);
  const [saving, setSaving] = useState(0);

  // Leaving the page would drop decisions that are still being saved.
  useEffect(() => {
    if (!saving) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saving]);

  const hide = (id: string, hidden: boolean) =>
    setGone((g) => {
      const next = new Set(g);
      if (hidden) next.add(id);
      else next.delete(id);
      return next;
    });

  async function decide(id: string, run: () => Promise<DecisionResult>, done: (r: { ref?: string; id?: string }) => Note) {
    hide(id, true);
    setErrors((e) => ({ ...e, [id]: "" }));
    setSaving((n) => n + 1);
    const r = await run().catch(() => ({ ok: false as const, error: "Couldn't reach the server." }));
    setSaving((n) => n - 1);
    if (r.ok) return setNote(done(r));
    hide(id, false);
    setErrors((e) => ({ ...e, [id]: r.error }));
    setNote({ text: `Not saved, so it is back in the list: ${r.error}` });
  }

  return { gone, errors, note: saving ? { text: `Saving ${saving} decision${saving === 1 ? "" : "s"}…` } : note, setNote, decide, restore: (id: string) => hide(id, false) };
}

export function VettingNote({ note }: { note: Note | null }) {
  return (
    <p role="status" className={note ? "mb-4 flex flex-wrap gap-x-3 rounded border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-800" : "sr-only"}>
      {note && (
        <>
          <span>{note.text}</span>
          {note.action}
        </>
      )}
    </p>
  );
}
