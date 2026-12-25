"use client";

import Link from "next/link";
import { vetDocument } from "@/lib/fp-hub/discovery-actions";
import { btnPrimary } from "./ui";
import { VettingNote, useVetting } from "./vetting";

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
  const { gone, errors, note, decide } = useVetting();
  const visible = items.filter((d) => !gone.has(d.id));
  return (
    <>
      <VettingNote note={note} />
      {visible.length === 0 && <p className="text-sm text-brand-muted">Nothing waiting.</p>}
      <ul className="divide-y divide-gray-100">
        {visible.map((d) => (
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
              <button type="button" onClick={() => decide(d.id, () => vetDocument(d.id, true), () => ({ text: `Accepted: ${d.title}` }))} className={`${btnPrimary} h-8 px-3 text-xs`}>
                Accept
              </button>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
