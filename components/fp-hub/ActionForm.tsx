"use client";

import { startTransition, useActionState } from "react";

type Action = (prev: { error?: string }, f: FormData) => Promise<{ error?: string }>;

/**
 * A form for a server action that returns {error} or redirects. Submits
 * without React's automatic form reset, so typed text survives an error.
 */
export default function ActionForm({ action, children, className, submit, submitClass, confirm }: { action: Action; children: React.ReactNode; className?: string; submit: string; submitClass?: string; confirm?: string }) {
  const [state, run, pending] = useActionState(action, {});
  return (
    <form
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        if (confirm && !window.confirm(confirm)) return;
        const data = new FormData(e.currentTarget);
        startTransition(() => run(data));
      }}
    >
      {children}
      {state.error && (
        <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2 mt-2">
          {state.error}
        </p>
      )}
      <button disabled={pending} className={submitClass ?? "mt-2 h-9 px-4 rounded bg-brand-navy text-white text-sm font-semibold disabled:opacity-50"}>
        {pending ? "Saving…" : submit}
      </button>
    </form>
  );
}
