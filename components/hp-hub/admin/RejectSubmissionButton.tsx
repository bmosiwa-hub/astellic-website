"use client";

import { useRef, useState } from "react";
import { rejectSubmission } from "@/lib/hp-hub/admin/review-actions";
import { REJECTION_REASONS } from "@/lib/hp-hub/constants";

const field =
  "w-full rounded border border-gray-300 bg-white px-3 text-sm text-brand-navy focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/15 outline-none";

/**
 * "Reject" button that opens a dialog asking why: a reason from the list
 * (e.g. "Already in HP-Hub") and an optional note, required for "Other".
 */
export default function RejectSubmissionButton({
  id,
  title,
  back = "list",
  className,
}: {
  id: string;
  title: string;
  back?: "list" | "detail";
  className?: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const needsNote = reason === "other";

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setReason("");
          dialogRef.current?.showModal();
        }}
        className={
          className ??
          "inline-flex items-center justify-center h-9 px-3 rounded border border-red-300 bg-white text-red-700 text-sm font-semibold hover:bg-red-50"
        }
      >
        Reject
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby={`reject-${id}-title`}
        className="w-[min(32rem,calc(100vw-2rem))] rounded-lg p-0 shadow-xl backdrop:bg-brand-navy/40"
        onClose={() => setPending(false)}
      >
        <form action={rejectSubmission} onSubmit={() => setPending(true)} className="p-5 sm:p-6 space-y-4">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="back" value={back} />
          <div>
            <h2 id={`reject-${id}-title`} className="text-lg font-bold text-brand-navy">
              Reject submission
            </h2>
            <p className="text-sm text-brand-muted mt-1 line-clamp-2">{title}</p>
          </div>

          <div>
            <label htmlFor={`reject-${id}-reason`} className="block text-sm font-semibold text-brand-navy mb-1">
              Reason
            </label>
            <select
              id={`reject-${id}-reason`}
              name="reason"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className={`${field} h-10`}
            >
              <option value="" disabled>
                Choose a reason…
              </option>
              {REJECTION_REASONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor={`reject-${id}-note`} className="block text-sm font-semibold text-brand-navy mb-1">
              Note {needsNote ? <span className="text-red-700">*</span> : <span className="font-normal text-brand-muted">(optional)</span>}
            </label>
            <textarea
              id={`reject-${id}-note`}
              name="note"
              rows={3}
              maxLength={2000}
              required={needsNote}
              placeholder={reason === "already-in-hub" ? "e.g. the existing record's title or link" : "Internal note"}
              className={`${field} py-2`}
            />
          </div>

          <p className="text-xs text-brand-muted">The submission leaves the review queue. The reason is kept with it under &ldquo;Closed&rdquo;.</p>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="h-10 px-4 rounded border border-gray-300 bg-white text-sm font-semibold text-brand-navy hover:border-brand-navy"
            >
              Cancel
            </button>
            <button type="submit" disabled={pending || !reason} className="h-10 px-4 rounded bg-red-700 text-white text-sm font-semibold hover:bg-red-800 disabled:opacity-50">
              {pending ? "Rejecting…" : "Reject submission"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
