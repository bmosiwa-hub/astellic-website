import Link from "next/link";
import { Pill } from "./ui";
import { EXTRACT_KIND_LABELS, FP_BASE_PATH, STATEMENT_LABELS, VALIDATION_LABELS } from "@/lib/fp-hub/constants";
import { valueLine } from "@/lib/fp-hub/evidence-queries";

export const STATUS_TONE = { PENDING_REVIEW: "amber", APPROVED: "green", AMENDED: "green", REJECTED: "gray", REQUIRES_VALIDATION: "red", SUPERSEDED: "gray" } as const;

export interface CardEntry {
  id: string;
  ref: string;
  locator: string;
  quote: string | null;
  kind: string;
  statementType: string;
  thematicCategory: string | null;
  summary: string;
  originalValue: unknown;
  currentValue: unknown;
  origin: string;
  aiModel: string | null;
  confidence: string | null;
  status: string;
  notes: string | null;
  document: { id: string; ref: string; title: string };
  country: { name: string | null; slotLabel: string } | null;
}

/** Short search term from a quote, to open the document where the quote is. */
function findTerm(quote: string): string {
  return quote.replace(/\s+/g, " ").trim().slice(0, 60).replace(/\s\S*$/, "");
}

/** One evidence entry with its source location; shows original and corrected values side by side when they differ. */
export default function EvidenceCard({ e, children }: { e: CardEntry; children?: React.ReactNode }) {
  const original = (e.originalValue ?? {}) as Record<string, unknown>;
  const current = (e.currentValue ?? null) as Record<string, unknown> | null;
  const amended = current && JSON.stringify(current) !== JSON.stringify(original);
  const shown = current ?? original;
  const line = valueLine(shown);
  const quoteHref = `${FP_BASE_PATH}/documents/${e.document.id}?${new URLSearchParams(e.quote ? { t: findTerm(e.quote) } : {}).toString()}`;

  return (
    <article className="bg-white border border-gray-200 rounded-lg p-4 space-y-3">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-brand-muted">
            <Link href={`${FP_BASE_PATH}/evidence/${e.id}`} className="font-mono text-brand-navy hover:underline">
              {e.ref}
            </Link>{" "}
            · {e.country ? (e.country.name ?? e.country.slotLabel) : "Global"} · {EXTRACT_KIND_LABELS[e.kind]} · {STATEMENT_LABELS[e.statementType]}
            {e.thematicCategory ? ` · ${e.thematicCategory}` : ""}
          </p>
          <p className="text-sm font-semibold text-brand-navy mt-1">{String(shown.text ?? e.summary)}</p>
          {line && <p className="text-sm text-brand-navy mt-0.5">{line}</p>}
        </div>
        <div className="text-right shrink-0">
          <Pill tone={STATUS_TONE[e.status as keyof typeof STATUS_TONE]}>{VALIDATION_LABELS[e.status]}</Pill>
          <p className="text-[11px] text-brand-muted mt-1">
            {e.origin === "AI_EXTRACTED" ? `AI-suggested${e.aiModel ? ` (${e.aiModel})` : ""}` : e.origin === "IMPORTED" ? "Imported" : "Entered manually"}
            {e.confidence ? ` · ${e.confidence.toLowerCase()} confidence` : ""}
          </p>
        </div>
      </header>

      <div className="text-sm border-l-2 border-brand-teal/40 pl-3">
        <p className="text-xs text-brand-muted">
          Source:{" "}
          <Link href={quoteHref} className="text-brand-navy hover:underline">
            {e.document.title}
          </Link>{" "}
          ({e.document.ref}) · <span className="font-semibold text-brand-navy">{e.locator}</span>
        </p>
        {e.quote ? <p className="mt-1 italic text-gray-800 whitespace-pre-wrap">“{e.quote}”</p> : <p className="mt-1 text-xs text-brand-muted">No quote recorded.</p>}
      </div>

      {amended && (
        <p className="text-xs text-brand-muted">
          Originally recorded as: {String(original.text ?? "")}
          {valueLine(original) ? ` — ${valueLine(original)}` : ""}
        </p>
      )}
      {e.notes && <p className="text-xs text-brand-muted">Notes: {e.notes}</p>}
      {children}
    </article>
  );
}
