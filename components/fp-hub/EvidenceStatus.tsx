import type { ScopeState } from "@/lib/fp-hub/insight-engine";
import { fmtDate } from "./ui";

/** How much vetted evidence each country has, and what the scheduled task in the Claude app has yet to read. */
export default function EvidenceStatus({ scopes }: { scopes: ScopeState[] }) {
  return (
    <>
      <p className="mb-2 text-sm text-brand-muted">The scheduled task in your Claude app reads newly vetted evidence and adds drafts here. To start it at once, press Run now on the task in the app. New drafts replace earlier ones that nobody has edited.</p>
      <ul className="divide-y divide-gray-100">
        {scopes.map((s) => (
          <li key={s.countryId ?? "global"} className="py-2.5">
            <p className="text-sm font-semibold text-brand-navy">{s.name}</p>
            <p className="text-xs text-brand-muted">
              {s.vetted} vetted document{s.vetted === 1 ? "" : "s"}
              {s.waiting > 0 && ` · ${s.waiting} waiting for Claude`}
              {s.lastFinished && ` · last summarised ${fmtDate(s.lastFinished)}`}
            </p>
            {s.unreadable > 0 && (
              <p className="text-xs text-amber-800">
                {s.unreadable} vetted document{s.unreadable === 1 ? " has" : "s have"} no readable text, so Claude can&rsquo;t use {s.unreadable === 1 ? "it" : "them"}. Upload a copy of the file.
              </p>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
