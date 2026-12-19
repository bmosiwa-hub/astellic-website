"use client";

import { useActionState } from "react";
import { createHubAccount, type CreateAccountState } from "@/lib/fp-hub/admin-actions";
import { FP_ROLE_LABELS } from "@/lib/fp-hub/role-labels";

const input =
  "w-full h-10 rounded border border-gray-300 bg-white px-3 text-sm text-brand-navy focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/15 outline-none";

export default function CreateAccountForm() {
  const [state, action, pending] = useActionState<CreateAccountState, FormData>(createHubAccount, {});
  if (state.created) {
    return (
      <div role="status" className="border border-amber-200 bg-amber-50 rounded px-4 py-3 text-sm text-amber-900 space-y-2">
        <p>
          Account created for <strong>{state.created.email}</strong>.
        </p>
        <p>
          Temporary password: <code className="font-mono font-semibold select-all bg-white px-1.5 py-0.5 rounded">{state.created.tempPassword}</code>
        </p>
        <p className="text-xs">
          Share it securely, separately from the email address. It&rsquo;s shown only this once; the user must change it at first sign-in at
          /fp_financing_hub/portal/login. Then assign their countries in the table above.
        </p>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-3">
      <input name="name" required placeholder="Full name" maxLength={200} className={input} aria-label="Full name" />
      <input name="email" type="email" required placeholder="Email" className={input} aria-label="Email" />
      <select name="role" defaultValue="READ_ONLY" className={input} aria-label="Role">
        {Object.entries(FP_ROLE_LABELS).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
      {state.error && (
        <p role="alert" className="text-sm text-red-700">
          {state.error}
        </p>
      )}
      <button disabled={pending} className="h-10 px-4 rounded bg-brand-navy text-white text-sm font-semibold disabled:opacity-60">
        {pending ? "Creating…" : "Create account"}
      </button>
      <p className="text-xs text-brand-muted">The account can use the FP Hub only; it can&rsquo;t sign in to Astelfin or HP-Hub. New members see no countries until you assign them.</p>
    </form>
  );
}
