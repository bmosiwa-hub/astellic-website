"use client";

import Link from "next/link";
import { acceptCandidate, rejectCandidate, undoReject } from "@/lib/fp-hub/discovery-actions";
import { btnPrimary, btnSecondary } from "./ui";
import { VettingNote, useVetting } from "./vetting";

export interface CandidateCard {
  id: string;
  url: string;
  title: string;
  publisher: string | null;
  year: number | null;
  docType: string;
  country: string | null;
  topic: string | null;
  summary: string | null;
  keyPoints: string[];
  found: string;
}

/** Documents found online. Accept (vetted for analysis) and Reject take effect, and clear the card, on one click. */
export default function CandidateList({ items, base, docTypeLabels, canDecide }: { items: CandidateCard[]; base: string; docTypeLabels: Record<string, string>; canDecide: boolean }) {
  const { gone, errors, note, setNote, decide, restore } = useVetting();

  async function undo(id: string) {
    setNote(null);
    const r = await undoReject(id).catch(() => ({ ok: false as const, error: "Couldn't reach the server." }));
    if (r.ok) restore(id);
    else setNote({ text: r.error });
  }
  const accept = (c: CandidateCard) =>
    decide(c.id, () => acceptCandidate(c.id), (r) => ({
      text: `Accepted: ${c.title}`,
      action: (
        <Link href={`${base}/documents/${r.id}`} className="font-semibold text-brand-teal hover:underline">
          Open {r.ref}
        </Link>
      ),
    }));
  const reject = (c: CandidateCard) =>
    decide(c.id, () => rejectCandidate(c.id), () => ({
      text: `Rejected: ${c.title}`,
      action: (
        <button type="button" onClick={() => undo(c.id)} className="font-semibold text-brand-teal hover:underline">
          Undo
        </button>
      ),
    }));

  const visible = items.filter((c) => !gone.has(c.id));
  return (
    <>
      <VettingNote note={note} />
      {visible.length === 0 && <p className="text-sm text-brand-muted">Nothing waiting.</p>}
      <ol className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
      {visible.map((c) => {
        return (
          <li key={c.id} className="flex gap-4 rounded border border-gray-200 bg-white p-4">
            <a href={c.url} target="_blank" rel="noopener noreferrer" className="shrink-0" tabIndex={-1} aria-hidden>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/fp-hub/thumb/candidate/${c.id}`} alt="" loading="lazy" className="h-36 w-27 w-[108px] rounded border border-gray-200 bg-white object-cover object-top" />
            </a>
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brand-teal">{docTypeLabels[c.docType] ?? c.docType}</p>
              <h3 className="text-sm font-semibold leading-snug text-brand-navy">
                <a href={c.url} target="_blank" rel="noopener noreferrer" className="hover:text-brand-teal">
                  {c.title} ↗
                </a>
              </h3>
              <p className="text-xs text-brand-muted">{[c.publisher, c.year, c.country ?? "Global"].filter(Boolean).join(" · ")}</p>
              <p className="truncate text-[11px] text-gray-500" title={c.url}>
                {c.url.replace(/^https?:\/\//, "")}
              </p>
              {c.summary && <p className="text-xs text-gray-800">{c.summary}</p>}
              {c.keyPoints.length > 0 && (
                <ul className="list-disc space-y-0.5 pl-4 text-xs text-gray-700">
                  {c.keyPoints.map((k, i) => (
                    <li key={i}>{k}</li>
                  ))}
                </ul>
              )}
              <p className="text-[11px] text-brand-muted">
                Found {c.found}
                {c.topic ? ` · ${c.topic}` : ""}
              </p>

              {canDecide && (
                <div className="pt-1">
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => accept(c)} className={`${btnPrimary} h-8 px-3 text-xs`}>
                      Accept
                    </button>
                    <button type="button" onClick={() => reject(c)} className={`${btnSecondary} h-8 px-3 text-xs`}>
                      Reject
                    </button>
                  </div>
                  {errors[c.id] && <p className="mt-1 text-xs text-red-700">{errors[c.id]}</p>}
                </div>
              )}
            </div>
          </li>
        );
      })}
      </ol>
    </>
  );
}
