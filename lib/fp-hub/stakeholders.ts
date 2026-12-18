/** Stakeholder analysis: pure rules. */
export const POSITION_LABELS: Record<string, string> = { SUPPORTIVE: "Supportive", NEUTRAL: "Neutral", OPPOSED: "Opposed", MIXED: "Mixed", UNKNOWN: "Unknown" };
export const BASIS_LABELS: Record<string, string> = { DOCUMENTED: "Documented in evidence", ANALYTICAL_HYPOTHESIS: "Analytical hypothesis", UNKNOWN: "Not established" };
export const CATEGORY_LABELS: Record<string, string> = {
  GOVERNMENT: "Government (other)",
  MINISTRY_OF_HEALTH: "Ministry of Health",
  MINISTRY_OF_FINANCE: "Ministry of Finance",
  PARLIAMENT: "Parliament",
  DEVELOPMENT_PARTNER: "Development partner",
  UN_AGENCY: "UN agency",
  CIVIL_SOCIETY: "Civil society",
  PRIVATE_SECTOR: "Private sector",
  PROFESSIONAL_ASSOCIATION: "Professional association",
  RESEARCH_INSTITUTION: "Research institution",
  COMMUNITY_ORGANISATION: "Community organisation",
  OTHER: "Other",
};

/** Reads an optional 1–5 rating. Empty means not rated (never 0). */
export function readScale(raw: string): { ok: true; value: number | null } | { ok: false } {
  const s = raw.trim();
  if (!s) return { ok: true, value: null };
  return /^[1-5]$/.test(s) ? { ok: true, value: Number(s) } : { ok: false };
}

/** Influence–interest quadrant; null when either rating is missing. Scale midpoint 3 counts as high. */
export function quadrant(influence: number | null, interest: number | null): "MANAGE_CLOSELY" | "KEEP_SATISFIED" | "KEEP_INFORMED" | "MONITOR" | null {
  if (influence == null || interest == null) return null;
  const hiInf = influence >= 3;
  const hiInt = interest >= 3;
  return hiInf && hiInt ? "MANAGE_CLOSELY" : hiInf ? "KEEP_SATISFIED" : hiInt ? "KEEP_INFORMED" : "MONITOR";
}
export const QUADRANT_LABELS = { MANAGE_CLOSELY: "Engage closely", KEEP_SATISFIED: "Keep satisfied", KEEP_INFORMED: "Keep informed", MONITOR: "Monitor" } as const;

/**
 * A position may be called "documented" only when a validated evidence entry
 * is linked; otherwise it is an analytical hypothesis and is labelled as one.
 */
export function basisProblem(basis: string, position: string | null, validatedEvidence: number): string | null {
  if (basis === "DOCUMENTED" && validatedEvidence === 0) return "A documented position needs at least one linked, validated evidence entry. Until then, record it as an analytical hypothesis.";
  if (basis !== "UNKNOWN" && (!position || position === "UNKNOWN")) return "Choose the position, or set the basis to “Not established”.";
  return null;
}

/** Confidential stakeholders are hidden from read-only members and left out of exports. */
export function canSeeConfidential(role: string): boolean {
  return role === "ADMIN" || role === "REVIEWER" || role === "ANALYST";
}
