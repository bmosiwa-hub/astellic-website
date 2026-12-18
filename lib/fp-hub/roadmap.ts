/**
 * FP2030 roadmap maturity profile. "Not evidenced" is kept apart from
 * "Absent" (score 0) and is excluded from averages, and the number of
 * unevidenced criteria is always reported alongside the average.
 * Weighting applies only when the assessment enables it with a rationale.
 */
import { MATURITY } from "./constants";

export type Maturity = (typeof MATURITY)[number]["key"];

export interface ScoreInput {
  code: string;
  rating: Maturity | null;
}

export interface Profile {
  scored: number;
  notEvidenced: number;
  notAssessed: number;
  /** Mean on the 0–4 scale over scored criteria; null when none are scored. */
  mean: string | null;
  weighted: boolean;
  caveats: string[];
}

export function scoreOf(rating: Maturity | null): number | null {
  if (!rating) return null;
  return MATURITY.find((m) => m.key === rating)?.score ?? null;
}

export function profile(
  scores: ScoreInput[],
  weighting?: { enabled: boolean; rationale?: string | null; weights?: Record<string, number> | null },
): Profile {
  const caveats: string[] = [];
  let num = 0;
  let den = 0;
  let scored = 0;
  let notEvidenced = 0;
  let notAssessed = 0;
  const useWeights = !!weighting?.enabled;
  if (useWeights && !weighting?.rationale?.trim()) {
    throw new Error("Weighted scoring needs a documented rationale.");
  }
  for (const s of scores) {
    if (s.rating === null) {
      notAssessed++;
      continue;
    }
    if (s.rating === "NOT_EVIDENCED") {
      notEvidenced++;
      continue;
    }
    const v = scoreOf(s.rating) as number;
    const w = useWeights ? (weighting?.weights?.[s.code] ?? 1) : 1;
    num += v * w;
    den += w;
    scored++;
  }
  if (notEvidenced) caveats.push(`${notEvidenced} criterion/criteria not evidenced; excluded from the average.`);
  if (notAssessed) caveats.push(`${notAssessed} criterion/criteria not yet assessed.`);
  if (useWeights) caveats.push("Weighted average; see the documented weighting rationale.");
  return {
    scored,
    notEvidenced,
    notAssessed,
    mean: den > 0 ? (Math.round((num / den) * 100) / 100).toFixed(2) : null,
    weighted: useWeights,
    caveats,
  };
}

// ── Assessment workflow ──────────────────────────────────────────────────────

export interface ScoreRow {
  code: string;
  title?: string;
  rating: Maturity | null;
  justification: string | null;
  evidenceCount: number;
}

/** What stops an assessment going to review. Every criterion needs a rating and a justification. */
export function readinessProblems(scores: ScoreRow[]): string[] {
  const out: string[] = [];
  const unrated = scores.filter((s) => !s.rating).map((s) => s.code);
  const unjustified = scores.filter((s) => s.rating && !s.justification?.trim()).map((s) => s.code);
  if (unrated.length) out.push(`Not yet rated: ${unrated.join(", ")}. Use “Not evidenced” where the evidence doesn't allow a rating.`);
  if (unjustified.length) out.push(`Ratings without a justification: ${unjustified.join(", ")}.`);
  return out;
}

/** Ratings 0–4 with no linked evidence. Shown as a warning, never hidden. */
export function unsupported(scores: ScoreRow[]): string[] {
  return scores.filter((s) => s.rating && s.rating !== "NOT_EVIDENCED" && s.evidenceCount === 0).map((s) => s.code);
}

export type AssessmentStatus = "DRAFT" | "IN_REVIEW" | "FINAL";
export type AssessmentMove = "SUBMIT" | "RETURN" | "FINALISE" | "REOPEN";

export function assessmentMove(status: AssessmentStatus, move: AssessmentMove, reason: string | null): { ok: true; status: AssessmentStatus } | { ok: false; error: string } {
  switch (move) {
    case "SUBMIT":
      return status === "DRAFT" ? { ok: true, status: "IN_REVIEW" } : { ok: false, error: "Only a draft can be sent for review." };
    case "RETURN":
      if (status !== "IN_REVIEW") return { ok: false, error: "Only an assessment in review can be returned." };
      return reason ? { ok: true, status: "DRAFT" } : { ok: false, error: "Say what needs changing." };
    case "FINALISE":
      return status === "IN_REVIEW" ? { ok: true, status: "FINAL" } : { ok: false, error: "Only an assessment in review can be finalised." };
    case "REOPEN":
      if (status !== "FINAL") return { ok: false, error: "Only a final assessment can be reopened." };
      return reason ? { ok: true, status: "DRAFT" } : { ok: false, error: "Give a reason for reopening." };
  }
}

/** Reads weights for the given codes. Each must be a positive number up to 10 (3 decimals). */
export function parseWeights(codes: string[], get: (code: string) => string): { ok: true; weights: Record<string, number> } | { ok: false; error: string } {
  const weights: Record<string, number> = {};
  for (const c of codes) {
    const raw = get(c).trim();
    if (!/^\d{1,2}(\.\d{1,3})?$/.test(raw) || Number(raw) <= 0 || Number(raw) > 10) return { ok: false, error: `Weight for ${c} must be a number above 0 and at most 10.` };
    weights[c] = Number(raw);
  }
  return { ok: true, weights };
}

export const ASSESSMENT_STATUS: Record<AssessmentStatus, { label: string; tone: "gray" | "amber" | "green" }> = {
  DRAFT: { label: "Draft", tone: "gray" },
  IN_REVIEW: { label: "In review", tone: "amber" },
  FINAL: { label: "Final", tone: "green" },
};
