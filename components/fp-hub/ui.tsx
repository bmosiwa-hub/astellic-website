/** FP Financing Hub building blocks (server components). Shared admin kit is re-exported. */
import type { ReactNode } from "react";
import { Pill } from "@/components/hp-hub/admin/ui";
export * from "@/components/hp-hub/admin/ui";

export const SECTION_STATUS_LABEL: Record<string, string> = {
  NOT_STARTED: "Not started",
  IN_PROGRESS: "In progress",
  DRAFT_COMPLETE: "Draft complete",
  REVIEWED: "Reviewed",
};

const SECTION_TONE = { NOT_STARTED: "gray", IN_PROGRESS: "blue", DRAFT_COMPLETE: "amber", REVIEWED: "green" } as const;

export function SectionStatus({ status }: { status: string }) {
  return <Pill tone={SECTION_TONE[status as keyof typeof SECTION_TONE] ?? "gray"}>{SECTION_STATUS_LABEL[status] ?? status}</Pill>;
}

/** A labelled progress bar. pct=null shows a plain status line, never an empty bar implying zero. */
export function ProgressRow({ label, pct, detail }: { label: string; pct: number | null; detail: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-xs font-semibold text-brand-navy">{label}</p>
        <p className="text-xs tabular-nums text-brand-muted">{pct === null ? "" : `${pct}%`}</p>
      </div>
      {pct !== null && (
        <div className="h-1.5 rounded-full bg-gray-100 mt-1 overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
          <div className="h-full bg-brand-teal rounded-full" style={{ width: `${pct}%` }} />
        </div>
      )}
      <p className="text-[11px] text-brand-muted mt-1">{detail}</p>
    </div>
  );
}

/** Shown wherever a figure would go but no validated data exist. */
export function NoData({ children = "Data not available" }: { children?: ReactNode }) {
  return <span className="text-sm text-brand-muted italic">{children}</span>;
}
