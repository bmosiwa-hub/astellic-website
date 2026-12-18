import { describe, expect, it } from "vitest";
import { recEditable, recMove } from "../lib/fp-hub/recommendations";
import { assessmentMove, parseWeights, profile, readinessProblems, unsupported, type ScoreRow } from "../lib/fp-hub/roadmap";
import { basisProblem, canSeeConfidential, quadrant, readScale } from "../lib/fp-hub/stakeholders";

const row = (code: string, rating: ScoreRow["rating"], justification: string | null = "because", evidenceCount = 1): ScoreRow => ({ code, rating, justification, evidenceCount });

describe("roadmap assessment", () => {
  it("needs every criterion rated and justified before review", () => {
    const p = readinessProblems([row("D1", "ESTABLISHED"), row("D2", null), row("D3", "NOT_EVIDENCED", "")]);
    expect(p.join(" ")).toMatch(/Not yet rated: D2/);
    expect(p.join(" ")).toMatch(/without a justification: D3/);
    expect(readinessProblems([row("D1", "ABSENT"), row("D2", "NOT_EVIDENCED")])).toEqual([]);
  });
  it("flags ratings with no evidence, but not 'Not evidenced'", () => {
    expect(unsupported([row("D1", "DEVELOPING", "x", 0), row("D2", "NOT_EVIDENCED", "x", 0), row("D3", "ABSENT", "x", 2)])).toEqual(["D1"]);
  });
  it("keeps Not evidenced out of the average and apart from Absent", () => {
    const p = profile([
      { code: "D1", rating: "ABSENT" },
      { code: "D2", rating: "STRONG_ADAPTIVE" },
      { code: "D3", rating: "NOT_EVIDENCED" },
    ]);
    expect(p.mean).toBe("2.00");
    expect(p.notEvidenced).toBe(1);
  });
  it("weights only with a rationale, and reads weights strictly", () => {
    expect(() => profile([{ code: "D1", rating: "ABSENT" }], { enabled: true, rationale: " " })).toThrow();
    const w = profile(
      [
        { code: "D1", rating: "ABSENT" },
        { code: "D2", rating: "STRONG_ADAPTIVE" },
      ],
      { enabled: true, rationale: "Agreed with client", weights: { D1: 1, D2: 3 } },
    );
    expect(w.mean).toBe("3.00");
    expect(parseWeights(["D1"], () => "0").ok).toBe(false);
    expect(parseWeights(["D1"], () => "11").ok).toBe(false);
    expect(parseWeights(["D1", "D2"], (c) => (c === "D1" ? "1.5" : "2"))).toEqual({ ok: true, weights: { D1: 1.5, D2: 2 } });
  });
  it("moves through draft, review and final; reopening needs a reason", () => {
    expect(assessmentMove("DRAFT", "SUBMIT", null)).toEqual({ ok: true, status: "IN_REVIEW" });
    expect(assessmentMove("DRAFT", "FINALISE", null).ok).toBe(false);
    expect(assessmentMove("IN_REVIEW", "RETURN", null).ok).toBe(false);
    expect(assessmentMove("FINAL", "REOPEN", null).ok).toBe(false);
    expect(assessmentMove("FINAL", "REOPEN", "new roadmap text")).toEqual({ ok: true, status: "DRAFT" });
  });
});

describe("recommendations", () => {
  const ctx = { reason: null, validatedEvidence: 1, involved: false };
  it("validation needs another reviewer and validated evidence", () => {
    expect(recMove("UNDER_REVIEW", "VALIDATE", { ...ctx, involved: true }).ok).toBe(false);
    expect(recMove("UNDER_REVIEW", "VALIDATE", { ...ctx, validatedEvidence: 0 }).ok).toBe(false);
    expect(recMove("UNDER_REVIEW", "VALIDATE", ctx)).toEqual({ ok: true, status: "VALIDATED" });
    expect(recMove("DRAFT", "VALIDATE", ctx).ok).toBe(false);
  });
  it("only drafts and items under review are editable", () => {
    expect(recEditable("DRAFT")).toBe(true);
    expect(recEditable("VALIDATED")).toBe(false);
    expect(recMove("VALIDATED", "REOPEN", { ...ctx, reason: "new evidence" })).toEqual({ ok: true, status: "DRAFT" });
    expect(recMove("DRAFT", "REOPEN", { ...ctx, reason: "x" }).ok).toBe(false);
  });
  it("adopting and dropping need a reason", () => {
    expect(recMove("SHARED_WITH_STAKEHOLDERS", "ADOPT", ctx).ok).toBe(false);
    expect(recMove("SHARED_WITH_STAKEHOLDERS", "ADOPT", { ...ctx, reason: "MoH memo" }).ok).toBe(true);
    expect(recMove("DRAFT", "DROP", ctx).ok).toBe(false);
  });
});

describe("stakeholders", () => {
  it("reads 1–5 or empty, never 0", () => {
    expect(readScale("")).toEqual({ ok: true, value: null });
    expect(readScale("0").ok).toBe(false);
    expect(readScale("5")).toEqual({ ok: true, value: 5 });
  });
  it("places quadrants only when both ratings exist", () => {
    expect(quadrant(5, 5)).toBe("MANAGE_CLOSELY");
    expect(quadrant(4, 2)).toBe("KEEP_SATISFIED");
    expect(quadrant(2, 4)).toBe("KEEP_INFORMED");
    expect(quadrant(1, 1)).toBe("MONITOR");
    expect(quadrant(null, 4)).toBeNull();
  });
  it("a documented position needs validated evidence", () => {
    expect(basisProblem("DOCUMENTED", "SUPPORTIVE", 0)).toMatch(/validated evidence/);
    expect(basisProblem("DOCUMENTED", "SUPPORTIVE", 1)).toBeNull();
    expect(basisProblem("ANALYTICAL_HYPOTHESIS", null, 0)).toMatch(/Choose the position/);
    expect(basisProblem("UNKNOWN", null, 0)).toBeNull();
  });
  it("hides confidential stakeholders from read-only members", () => {
    expect(canSeeConfidential("READ_ONLY")).toBe(false);
    expect(canSeeConfidential("ANALYST")).toBe(true);
  });
});
