/**
 * FP Financing Hub — roles, country scoping and the review state machine.
 * Pure functions: enforced on the server (lib/fp-hub/auth.ts), used on the
 * client only to hide controls.
 */

export type FpRoleName = "ADMIN" | "ANALYST" | "REVIEWER" | "READ_ONLY";

export type FpCapability =
  | "workspace.view"
  | "evidence.upload"
  | "evidence.extract" // run AI extraction (also needs per-document AI consent)
  | "data.edit" // create / edit draft records, narratives, assessments, stakeholders
  | "data.review" // approve / amend / reject extracts and financing records
  | "evidence.vet" // decide which evidence is analysed, and publish insights
  | "report.generate"
  | "report.export"
  | "country.manage" // create, rename, confirm, archive country workspaces
  | "reference.manage" // sources, agents, mechanisms, criteria, indicators
  | "members.manage"
  | "ai.authorise" // record the client's authorisation to send a document to external AI
  | "audit.view";

const GRANTS: Record<FpRoleName, FpCapability[]> = {
  READ_ONLY: ["workspace.view"],
  ANALYST: ["workspace.view", "evidence.upload", "evidence.extract", "data.edit", "report.generate", "report.export"],
  REVIEWER: ["workspace.view", "evidence.upload", "data.edit", "data.review", "report.generate", "report.export", "audit.view"],
  ADMIN: [
    "workspace.view",
    "evidence.upload",
    "evidence.extract",
    "data.edit",
    "data.review",
    "evidence.vet",
    "report.generate",
    "report.export",
    "country.manage",
    "reference.manage",
    "members.manage",
    "ai.authorise",
    "audit.view",
  ],
};

export function isFpRole(v: unknown): v is FpRoleName {
  return typeof v === "string" && v in GRANTS;
}

export function can(role: FpRoleName | null | undefined, cap: FpCapability): boolean {
  if (!role || !isFpRole(role)) return false;
  return GRANTS[role].includes(cap);
}

export interface FpAccessScope {
  role: FpRoleName;
  allCountries: boolean;
  countryIds: string[];
}

/** Whether the member may see a country workspace at all. */
export function canAccessCountry(scope: FpAccessScope | null, countryId: string | null): boolean {
  if (!scope) return false;
  if (countryId === null) return true; // global (cross-country) documents/library
  return scope.allCountries || scope.countryIds.includes(countryId);
}

/** Prisma `where` fragment restricting rows to the member's countries. */
export function countryFilter(scope: FpAccessScope): { countryId?: { in: string[] } } {
  return scope.allCountries ? {} : { countryId: { in: scope.countryIds } };
}

/** AI may only process a document when the member is allowed AND the client authorised it. */
export function aiAllowed(
  member: { role: FpRoleName; aiUseAllowed: boolean },
  doc: { aiProcessingAllowed: boolean; confidential: boolean },
  serverConfigured: boolean,
): { ok: true } | { ok: false; reason: string } {
  if (!serverConfigured) return { ok: false, reason: "AI extraction is not configured on the server (FP_HUB_AI_ENABLED / ANTHROPIC_API_KEY)." };
  if (!can(member.role, "evidence.extract")) return { ok: false, reason: "Your role cannot run AI extraction." };
  if (!member.aiUseAllowed) return { ok: false, reason: "An administrator has not enabled AI use for your account." };
  if (!doc.aiProcessingAllowed)
    return { ok: false, reason: "This document is not marked as authorised for external AI processing. Record the client's authorisation first." };
  return { ok: true };
}

/**
 * Online search and questions use the external AI service without a specific
 * document: online search sends only the typed request; questions send only
 * documents that mayUseDoc allows. Both need the server switch and an
 * administrator's per-member AI permission.
 */
export function aiAssistAllowed(
  member: { role: FpRoleName; aiUseAllowed: boolean },
  serverConfigured: boolean,
  use: "search" | "ask",
): { ok: true } | { ok: false; reason: string } {
  if (!serverConfigured) return { ok: false, reason: "AI features are switched off on the server (FP_HUB_AI_ENABLED / ANTHROPIC_API_KEY)." };
  if (use === "search" && !can(member.role, "evidence.upload")) return { ok: false, reason: "Your role cannot add evidence, so it cannot search online for it." };
  if (!can(member.role, "workspace.view")) return { ok: false, reason: "Your role cannot view the evidence library." };
  if (!member.aiUseAllowed) return { ok: false, reason: "An administrator has not enabled AI for your account (Administration → Members → May use AI)." };
  return { ok: true };
}

// ── Review state machine ──────────────────────────────────────────────────────

export type ReviewStatus = "PENDING_REVIEW" | "APPROVED" | "AMENDED" | "REJECTED" | "REQUIRES_VALIDATION" | "SUPERSEDED";
export type ReviewDecision = "APPROVE" | "AMEND" | "REJECT" | "REOPEN" | "FLAG";

export interface ReviewInput {
  status: ReviewStatus;
  originalValue: unknown;
  currentValue: unknown | null;
  createdById: string | null;
  origin: "AI_EXTRACTED" | "MANUAL" | "IMPORTED";
}

export interface ReviewOutcome {
  status: ReviewStatus;
  currentValue: unknown;
  /** Written to FpValidationEvent. */
  event: { action: string; fromStatus: ReviewStatus; toStatus: ReviewStatus; before: unknown; after: unknown; reason: string | null };
}

export class ReviewError extends Error {}

/**
 * Applies a reviewer's decision. Rules:
 *  • Only REVIEWER/ADMIN may decide.
 *  • Nobody approves a record they entered by hand (four-eyes). AI extracts
 *    have no human author, so any reviewer may decide them.
 *  • AMEND requires an edited value different from the current one; the
 *    original AI value is kept untouched.
 *  • REJECT and REOPEN require a reason. Approved data can only be reopened,
 *    never silently edited.
 */
export function applyReview(
  rec: ReviewInput,
  decision: ReviewDecision,
  actor: { memberId: string; role: FpRoleName },
  opts: { editedValue?: unknown; reason?: string | null } = {},
): ReviewOutcome {
  if (!can(actor.role, "data.review")) throw new ReviewError("Only reviewers and administrators can validate data.");
  if (rec.status === "SUPERSEDED") throw new ReviewError("This record has been superseded by a newer version.");
  const reason = opts.reason?.trim() || null;
  const before = rec.currentValue ?? rec.originalValue;
  const selfAuthored = rec.origin !== "AI_EXTRACTED" && rec.createdById === actor.memberId;

  const decided = (status: ReviewStatus, after: unknown, action: string): ReviewOutcome => ({
    status,
    currentValue: after,
    event: { action, fromStatus: rec.status, toStatus: status, before, after, reason },
  });

  switch (decision) {
    case "APPROVE":
    case "AMEND": {
      if (rec.status === "APPROVED" || rec.status === "AMENDED")
        throw new ReviewError("Already validated. Reopen it first to change it.");
      if (rec.status === "REJECTED") throw new ReviewError("Rejected. Reopen it first.");
      if (selfAuthored) throw new ReviewError("You entered this record; another reviewer must validate it.");
      if (decision === "APPROVE") return decided("APPROVED", before, "APPROVE");
      if (opts.editedValue === undefined) throw new ReviewError("An amendment needs the corrected value.");
      if (JSON.stringify(opts.editedValue) === JSON.stringify(before)) throw new ReviewError("The amended value is unchanged; approve instead.");
      if (!reason) throw new ReviewError("Explain the amendment.");
      return decided("AMENDED", opts.editedValue, "AMEND");
    }
    case "REJECT":
      if (rec.status === "REJECTED") throw new ReviewError("Already rejected.");
      if (!reason) throw new ReviewError("Give a reason for rejecting.");
      return decided("REJECTED", before, "REJECT");
    case "FLAG":
      if (!reason) throw new ReviewError("Say what needs validating.");
      return decided("REQUIRES_VALIDATION", before, "FLAG");
    case "REOPEN":
      if (rec.status === "PENDING_REVIEW") throw new ReviewError("Already awaiting review.");
      if (!reason) throw new ReviewError("Give a reason for reopening.");
      return decided("PENDING_REVIEW", before, "REOPEN");
  }
}
