/**
 * Recommendations register: pure rules.
 *  - Content is edited only while DRAFT or UNDER_REVIEW.
 *  - Validation needs a reviewer who neither created nor edited it, and at
 *    least one linked, validated evidence entry: recommendations must trace
 *    back to evidence.
 */
export type RecStatus = "DRAFT" | "UNDER_REVIEW" | "VALIDATED" | "SHARED_WITH_STAKEHOLDERS" | "ADOPTED" | "DROPPED";
export type RecMove = "SUBMIT" | "RETURN" | "VALIDATE" | "SHARE" | "ADOPT" | "DROP" | "REOPEN";

export const REC_STATUS_LABELS: Record<RecStatus, string> = {
  DRAFT: "Draft",
  UNDER_REVIEW: "Under review",
  VALIDATED: "Validated",
  SHARED_WITH_STAKEHOLDERS: "Shared with stakeholders",
  ADOPTED: "Adopted",
  DROPPED: "Dropped",
};
export const LEVEL_LABELS: Record<string, string> = { HIGH: "High", MEDIUM: "Medium", LOW: "Low" };
export const TIMEFRAME_LABELS: Record<string, string> = { SHORT: "Short term (under 12 months)", MEDIUM: "Medium term (1–3 years)", LONG: "Long term (over 3 years)" };

/** Moves an editor (data.edit) may make; all others need data.review. */
export const EDITOR_MOVES: RecMove[] = ["SUBMIT"];

export function recEditable(status: RecStatus): boolean {
  return status === "DRAFT" || status === "UNDER_REVIEW";
}

export function recMove(
  status: RecStatus,
  move: RecMove,
  ctx: { reason: string | null; validatedEvidence: number; involved: boolean },
): { ok: true; status: RecStatus } | { ok: false; error: string } {
  const need = (cond: boolean, error: string, next: RecStatus) => (cond ? ({ ok: true, status: next } as const) : ({ ok: false, error } as const));
  switch (move) {
    case "SUBMIT":
      return need(status === "DRAFT", "Only a draft can be sent for review.", "UNDER_REVIEW");
    case "RETURN":
      if (status !== "UNDER_REVIEW") return { ok: false, error: "Only a recommendation under review can be returned." };
      return need(!!ctx.reason, "Say what needs changing.", "DRAFT");
    case "VALIDATE":
      if (status !== "UNDER_REVIEW") return { ok: false, error: "Only a recommendation under review can be validated." };
      if (ctx.involved) return { ok: false, error: "You wrote or edited this recommendation, so another reviewer must validate it." };
      return need(ctx.validatedEvidence > 0, "Link at least one validated evidence entry before validating.", "VALIDATED");
    case "SHARE":
      return need(status === "VALIDATED", "Only a validated recommendation can be marked as shared.", "SHARED_WITH_STAKEHOLDERS");
    case "ADOPT":
      if (status !== "SHARED_WITH_STAKEHOLDERS" && status !== "VALIDATED") return { ok: false, error: "Only a validated or shared recommendation can be marked as adopted." };
      return need(!!ctx.reason, "Say who adopted it and where this is recorded.", "ADOPTED");
    case "DROP":
      if (status === "DROPPED") return { ok: false, error: "Already dropped." };
      return need(!!ctx.reason, "Give a reason for dropping it.", "DROPPED");
    case "REOPEN":
      if (recEditable(status)) return { ok: false, error: "It is already open for editing." };
      return need(!!ctx.reason, "Give a reason for reopening.", "DRAFT");
  }
}
