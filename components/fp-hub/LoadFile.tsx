"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useRef, useState } from "react";
import type { LoadResult } from "@/lib/fp-hub/load-files";
import { btnPrimary, btnSecondary } from "./ui";

const n = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

/** Choose a prepared file, see exactly what it would add, then add it. */
export default function LoadFile({ base }: { base: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState<"check" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [res, setRes] = useState<LoadResult | null>(null);

  async function send(body: string, save: boolean) {
    setBusy(save ? "save" : "check");
    setError(null);
    try {
      const r = await fetch("/api/fp-hub/load", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: body, save }) });
      const j = await r.json().catch(() => ({ error: "The server's reply couldn't be read. Reload the page and try again." }));
      if (r.ok) {
        setRes(j as LoadResult);
        if (save) startTransition(() => router.refresh());
      } else setError(j.error);
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    }
    setBusy(null);
  }

  function reset() {
    setText(null);
    setRes(null);
    setError(null);
    if (input.current) input.current.value = "";
  }

  async function choose(f: File | undefined) {
    setRes(null);
    setError(null);
    setText(null);
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) return setError("The file is larger than 2 MB.");
    const t = await f.text();
    setText(t);
    await send(t, false);
  }

  const evidence = res?.kind === "evidence";
  const adding = res ? (res.kind === "evidence" ? res.result.add.length : res.kind === "insights" ? res.result.keep.length : 1) : 0;
  const what = evidence ? n(adding, "source") : res?.kind === "insights" ? `${adding} draft ${adding === 1 ? "summary" : "summaries"}` : "draft insight";
  const left = !res || res.kind === "snapshot" ? [] : res.kind === "evidence" ? res.result.left.map((l) => ({ t: l.title, r: l.reason })) : res.result.left.map((l) => ({ t: l.headline, r: l.reason }));

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="fp-load" className="block text-sm font-semibold text-brand-navy">
          File from Claude (.json)
        </label>
        <input ref={input} id="fp-load" type="file" accept=".json,application/json" disabled={busy !== null} onChange={(e) => choose(e.target.files?.[0])} className="mt-1 block text-sm" />
      </div>
      <p aria-live="polite" className="text-sm text-brand-muted empty:hidden">
        {busy === "check" ? "Checking the file. This can take a minute…" : busy === "save" ? "Adding…" : ""}
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {res && busy !== "check" && (
        <div className="space-y-3">
          {res.saved ? (
            <p role="status" className="text-sm font-semibold text-green-800">
              {evidence ? `${what} added for vetting. ` : res.kind === "snapshot" ? "Draft insight added. " : `${what} added. `}
              <Link href={`${base}/${evidence ? "discovery" : res.kind === "snapshot" ? "insights" : "summaries"}`} className="text-brand-teal underline">
                {evidence ? "Vet evidence" : "Review drafts"}
              </Link>
            </p>
          ) : (
            <p className="text-sm font-semibold text-brand-navy">{adding ? `Ready to add ${what}${res.kind === "insights" ? ` for ${res.result.country}` : res.kind === "snapshot" ? ` for ${res.result.area} (${res.result.level.toLowerCase()} level)` : ""}` : "Nothing new to add from this file"}</p>
          )}
          {!res.saved && res.kind === "insights" && adding > 0 && res.result.draftsReplaced > 0 && (
            <p className="text-sm text-amber-800">
              This replaces the {n(res.result.draftsReplaced, "draft")} now waiting for {res.result.country}. Published summaries stay as they are.
            </p>
          )}
          {!res.saved && res.kind === "snapshot" && (res.result.replacesDraft || res.result.updates) && (
            <p className="text-sm text-amber-800">
              {res.result.replacesDraft && `This replaces the draft now waiting for ${res.result.area}. `}
              {res.result.updates && `The published insight (${res.result.updates}) stays until you publish this one.`}
            </p>
          )}
          <ul className="divide-y divide-gray-100 text-sm">
            {res.kind === "evidence"
              ? res.result.add.map((a) => (
                  <li key={a.url} className="py-2">
                    <a href={a.url} target="_blank" rel="noopener noreferrer" className="text-brand-navy hover:underline">
                      {a.title}
                    </a>
                    <span className="text-xs text-brand-muted"> · {a.country}</span>
                    {a.note && <p className="text-xs text-amber-800">{a.note}</p>}
                  </li>
                ))
              : (res.kind === "snapshot" ? [{ headline: `${res.result.title} (${n(res.result.documents, "source")})`, warnings: res.result.warnings }] : res.result.keep).map((k, i) => (
                  <li key={i} className="py-2">
                    {k.headline}
                    {k.warnings.map((w) => (
                      <p key={w} className="text-xs text-amber-800">
                        {w}
                      </p>
                    ))}
                  </li>
                ))}
          </ul>
          {left.length > 0 && (
            <div>
              <p className="text-sm font-semibold text-brand-navy">Left out ({left.length})</p>
              <ul className="text-xs text-brand-muted">
                {left.map((l, i) => (
                  <li key={i} className="py-1">
                    {l.t}: {l.r}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex gap-2">
            {!res.saved && adding > 0 && (
              <button type="button" disabled={busy !== null} onClick={() => text && send(text, true)} className={btnPrimary}>
                {busy === "save" ? "Adding…" : res.kind === "snapshot" ? "Add as a draft" : `Add ${what}`}
              </button>
            )}
            <button type="button" disabled={busy !== null} onClick={reset} className={btnSecondary}>
              {res.saved || !adding ? "Load another file" : "Cancel"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
