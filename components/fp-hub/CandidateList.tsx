"use client";

import Link from "next/link";
import { useState } from "react";
import { acceptCandidate, rejectCandidate } from "@/lib/fp-hub/discovery-actions";
import { btnPrimary, btnSecondary, inputCls } from "./ui";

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

type State = { kind: "idle" } | { kind: "busy" } | { kind: "rejecting"; reason: string } | { kind: "accepted"; ref: string; id: string } | { kind: "rejected" } | { kind: "error"; error: string };

/** Documents found online, each with Accept (library + public site) and Reject. */
export default function CandidateList({ items, base, docTypeLabels, canDecide }: { items: CandidateCard[]; base: string; docTypeLabels: Record<string, string>; canDecide: boolean }) {
  const [state, setState] = useState<Record<string, State>>({});
  // Accepted cards leave the server's list when the page refreshes; keep them here with their confirmation.
  const [accepted, setAccepted] = useState<CandidateCard[]>([]);
  const set = (id: string, s: State) => setState((m) => ({ ...m, [id]: s }));

  async function accept(id: string) {
    set(id, { kind: "busy" });
    const r = await acceptCandidate(id).catch(() => ({ ok: false as const, error: "Couldn't reach the server." }));
    if (r.ok) {
      const card = items.find((c) => c.id === id);
      if (card) setAccepted((a) => [card, ...a.filter((c) => c.id !== id)]);
    }
    set(id, r.ok ? { kind: "accepted", ref: r.ref!, id: r.id! } : { kind: "error", error: r.error });
  }
  async function reject(id: string, reason: string) {
    set(id, { kind: "busy" });
    const r = await rejectCandidate(id, reason).catch(() => ({ ok: false as const, error: "Couldn't reach the server." }));
    set(id, r.ok ? { kind: "rejected" } : { kind: "error", error: r.error });
  }

  const visible = [...accepted.filter((a) => !items.some((c) => c.id === a.id)), ...items].filter((c) => state[c.id]?.kind !== "rejected");
  if (!visible.length) return <p className="text-sm text-brand-muted">Nothing waiting for review.</p>;

  return (
    <ol className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
      {visible.map((c) => {
        const s = state[c.id] ?? { kind: "idle" };
        return (
          <li key={c.id} className={`flex gap-4 rounded border bg-white p-4 ${s.kind === "accepted" ? "border-green-300 bg-green-50/40" : "border-gray-200"}`}>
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
                  {s.kind === "accepted" ? (
                    <p className="text-xs font-semibold text-green-800">
                      Accepted as{" "}
                      <Link href={`${base}/documents/${s.id}`} className="text-brand-teal hover:underline">
                        {s.ref}
                      </Link>{" "}
                      and shown on the public site.
                    </p>
                  ) : s.kind === "rejecting" ? (
                    <div className="space-y-1.5">
                      <input
                        autoFocus
                        value={s.reason}
                        onChange={(e) => set(c.id, { kind: "rejecting", reason: e.target.value })}
                        placeholder="Reason (optional), e.g. not about FP financing"
                        className={`${inputCls} h-8 text-xs`}
                        maxLength={500}
                      />
                      <div className="flex gap-2">
                        <button type="button" onClick={() => reject(c.id, s.reason)} className={`${btnPrimary} h-8 px-3 text-xs`}>
                          Reject
                        </button>
                        <button type="button" onClick={() => set(c.id, { kind: "idle" })} className={`${btnSecondary} h-8 px-3 text-xs`}>
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <button type="button" disabled={s.kind === "busy"} onClick={() => accept(c.id)} className={`${btnPrimary} h-8 px-3 text-xs`}>
                        {s.kind === "busy" ? "Working…" : "Accept"}
                      </button>
                      <button type="button" disabled={s.kind === "busy"} onClick={() => set(c.id, { kind: "rejecting", reason: "" })} className={`${btnSecondary} h-8 px-3 text-xs`}>
                        Reject
                      </button>
                    </div>
                  )}
                  {s.kind === "error" && <p className="mt-1 text-xs text-red-700">{s.error}</p>}
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
