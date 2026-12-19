import Link from "next/link";
import { inputCls } from "@/components/fp-hub/ui";
import { linkEvidence, unlinkEvidence } from "@/lib/fp-hub/link-actions";
import type { LinkEntity, LinkRow } from "@/lib/fp-hub/link-queries";
import { FP_BASE_PATH } from "@/lib/fp-hub/constants";

const BASE = FP_BASE_PATH;

/** Linked evidence with an add-by-reference form. Server component; the server re-checks everything. */
export default function EvidenceLinks({ entityType, entityId, links, canEdit, compact }: { entityType: LinkEntity; entityId: string; links: LinkRow[]; canEdit: boolean; compact?: boolean }) {
  return (
    <div className="space-y-2">
      {links.length === 0 ? (
        <p className="text-xs text-brand-muted italic">No evidence linked.</p>
      ) : (
        <ul className="space-y-1.5">
          {links.map((l) => (
            <li key={l.id} className="text-xs flex items-start gap-2">
              <div className="flex-1 min-w-0">
                <Link href={`${BASE}/evidence/${l.extract.id}`} className="font-semibold text-brand-navy underline">
                  {l.extract.ref}
                </Link>{" "}
                <span className="text-gray-700">{l.extract.summary}</span>{" "}
                <span className="text-brand-muted">
                  ({l.extract.document.ref}, {l.extract.locator})
                </span>
                {l.note && <span className="block text-brand-muted">Note: {l.note}</span>}
              </div>
              {canEdit && (
                <form action={unlinkEvidence}>
                  <input type="hidden" name="entityType" value={entityType} />
                  <input type="hidden" name="entityId" value={entityId} />
                  <input type="hidden" name="linkId" value={l.id} />
                  <button className="text-red-700 hover:underline" aria-label={`Unlink ${l.extract.ref}`}>
                    Unlink
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <form action={linkEvidence} className={`flex flex-wrap items-end gap-2 ${compact ? "" : "pt-1"}`}>
          <input type="hidden" name="entityType" value={entityType} />
          <input type="hidden" name="entityId" value={entityId} />
          <label className="w-32">
            <span className="block text-[11px] font-semibold text-brand-navy">Evidence ref</span>
            <input name="ref" required placeholder="EV-00012" className={`${inputCls} h-8`} />
          </label>
          <label className="flex-1 min-w-40">
            <span className="block text-[11px] font-semibold text-brand-navy">What it shows (optional)</span>
            <input name="note" maxLength={500} className={`${inputCls} h-8`} />
          </label>
          <button className="h-8 px-3 rounded border border-gray-300 bg-white text-xs font-semibold text-brand-navy">Link evidence</button>
        </form>
      )}
    </div>
  );
}
