"use client";

import Link from "next/link";
import { useState } from "react";
import { vetDocument } from "@/lib/fp-hub/discovery-actions";
import { btnPrimary } from "./ui";

export interface UploadRow {
  id: string;
  ref: string;
  title: string;
  detail: string;
  confidential: boolean;
  readable: boolean;
}

/** Uploaded or hand-added evidence waiting for an administrator. */
export default function VetUploads({ items, base, canDecide }: { items: UploadRow[]; base: string; canDecide: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  async function approve(id: string) {
    setBusy(id);
    const r = await vetDocument(id, true).catch(() => ({ ok: false as const, error: "Couldn't reach the server." }));
    setErrors((e) => ({ ...e, [id]: r.ok ? "" : r.error }));
    setBusy(null);
  }
  return (
    <ul className="divide-y divide-gray-100">
      {items.map((d) => (
        <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="min-w-0">
            <Link href={`${base}/documents/${d.id}`} className="text-sm font-semibold text-brand-navy hover:underline">
              {d.title}
            </Link>
            <p className="text-xs text-brand-muted">
              {d.ref} · {d.detail}
            </p>
            {d.confidential && <p className="text-xs text-amber-800">Marked confidential: it can&rsquo;t feed public insights. Open it to change that.</p>}
            {!d.readable && <p className="text-xs text-amber-800">No text could be read from it, so it can&rsquo;t be analysed.</p>}
            {errors[d.id] && <p className="text-xs text-red-700">{errors[d.id]}</p>}
          </div>
          {canDecide && !d.confidential && (
            <button type="button" disabled={busy === d.id} onClick={() => approve(d.id)} className={`${btnPrimary} h-8 px-3 text-xs`}>
              {busy === d.id ? "Working…" : "Approve for analysis"}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
