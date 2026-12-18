"use server";

/**
 * Review decisions on evidence entries: approve, amend, reject, flag, reopen.
 *
 *  - The rules live in applyReview (permissions.ts): reviewers only; nobody
 *    validates an entry they typed in themselves (four-eyes); amendments and
 *    rejections need a reason; validated entries can only be reopened.
 *  - The AI's (or author's) original value is never changed: an amendment is
 *    stored as currentValue, and the database refuses edits to originalValue.
 *  - Every decision is written to the append-only validation history and to the
 *    site audit log, in one transaction with the status change.
 *  - The update only applies if the entry is unchanged since the reviewer
 *    opened it, so two reviewers can't overwrite each other.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { fpAudit, FpAuthError, requireFp } from "./auth";
import { FP_BASE_PATH } from "./constants";
import { readValue } from "./extract-value";
import { applyReview, ReviewError, type ReviewDecision } from "./permissions";

export interface ReviewState {
  error?: string;
}

const DECISIONS: ReviewDecision[] = ["APPROVE", "AMEND", "REJECT", "FLAG", "REOPEN"];
const PAST: Record<ReviewDecision, string> = {
  APPROVE: "approved",
  AMEND: "approved with correction",
  REJECT: "rejected",
  FLAG: "flagged for validation",
  REOPEN: "reopened for review",
};

export async function reviewExtract(_prev: ReviewState, f: FormData): Promise<ReviewState> {
  const id = String(f.get("id") ?? "");
  const decision = String(f.get("decision") ?? "") as ReviewDecision;
  const reason = String(f.get("reason") ?? "").trim().slice(0, 2000) || null;
  const seenAt = String(f.get("seenAt") ?? "");
  if (!DECISIONS.includes(decision)) return { error: "Choose a decision." };

  const rec = await prisma.fpEvidenceExtract.findUnique({ where: { id } });
  if (!rec) return { error: "Entry not found." };
  let actor;
  try {
    actor = await requireFp("data.review", rec.countryId);
  } catch (e) {
    return { error: e instanceof FpAuthError ? e.message : "You don't have permission to do that." };
  }
  if (seenAt && rec.updatedAt.toISOString() !== seenAt) return { error: `${rec.ref} was changed by someone else since you opened it. Reload the page and check it again.` };

  let editedValue: unknown;
  if (decision === "AMEND") {
    const text = String(f.get("summary") ?? "").trim().slice(0, 4000);
    if (!text) return { error: "The amended entry needs its summary." };
    const read = readValue(f, rec.kind, text);
    if ("error" in read) return { error: read.error };
    editedValue = read.value;
  }

  let outcome;
  try {
    outcome = applyReview(
      { status: rec.status, originalValue: rec.originalValue, currentValue: rec.currentValue, createdById: rec.createdById, origin: rec.origin },
      decision,
      actor,
      { editedValue, reason },
    );
  } catch (e) {
    if (e instanceof ReviewError) return { error: e.message };
    throw e;
  }

  // A decision records who made it; reopening clears the reviewer so the entry is plainly unvalidated again.
  const decided = outcome.status !== "PENDING_REVIEW";
  try {
    await prisma.$transaction(async (tx) => {
      const n = await tx.fpEvidenceExtract.updateMany({
        where: { id, status: rec.status, updatedAt: rec.updatedAt },
        data: {
          status: outcome.status,
          currentValue: outcome.currentValue as object,
          reviewerId: decided ? actor.memberId : null,
          reviewedAt: decided ? new Date() : null,
        },
      });
      if (n.count !== 1) throw new ReviewError(`${rec.ref} was changed by someone else just now. Reload the page and check it again.`);
      await tx.fpValidationEvent.create({
        data: {
          entityType: "FpEvidenceExtract",
          entityId: id,
          action: outcome.event.action,
          fromStatus: outcome.event.fromStatus,
          toStatus: outcome.event.toStatus,
          before: outcome.event.before as object,
          after: outcome.event.after as object,
          reason: outcome.event.reason,
          actorId: actor.memberId,
        },
      });
    });
  } catch (e) {
    if (e instanceof ReviewError) return { error: e.message };
    throw e;
  }

  await fpAudit(actor, {
    action: decision === "APPROVE" || decision === "AMEND" ? "APPROVE" : decision === "REJECT" ? "REJECT" : "UPDATE",
    entityType: "FpEvidenceExtract",
    entityId: id,
    previousValue: { status: rec.status, value: outcome.event.before },
    newValue: { status: outcome.status, value: outcome.currentValue },
    detail: `${rec.ref} ${PAST[decision]}${reason ? `: ${reason}` : ""}`,
  });
  revalidatePath(FP_BASE_PATH, "layout");
  // Back to where the reviewer was (only hub paths), with a confirmation.
  const back = String(f.get("back") ?? "");
  const path = back.startsWith(`${FP_BASE_PATH}/`) && !back.includes("//") ? back.split("#")[0] : `${FP_BASE_PATH}/review`;
  const [base, query = ""] = path.split("?");
  const q = new URLSearchParams(query);
  q.delete("ok");
  q.set("ok", `${rec.ref} ${PAST[decision]}.`);
  redirect(`${base}?${q.toString()}`);
}
