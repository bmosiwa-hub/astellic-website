"use server";

/**
 * FP2030 roadmap assessment: create, score, weight and move through review.
 *  - Scores change only while the assessment is a draft (final ones are also
 *    locked by a database trigger).
 *  - Every rating, including "Not evidenced", needs a justification.
 *  - Finalising needs a reviewer who scored or edited nothing in it.
 *  - Every change goes to the validation history and the audit log.
 */
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { fpAudit, FpAuthError, requireFp, type FpActor } from "./auth";
import { FP_BASE_PATH, MATURITY } from "./constants";
import { assessmentMove, parseWeights, readinessProblems, type AssessmentMove, type Maturity } from "./roadmap";

export interface RoadmapState {
  error?: string;
}
const str = (f: FormData, k: string, max: number) => String(f.get(k) ?? "").trim().slice(0, max);
const opt = (f: FormData, k: string, max: number) => str(f, k, max) || null;
const enc = encodeURIComponent;
const page = (id: string, q = "", hash = "") => `${FP_BASE_PATH}/roadmap/${id}${q ? `?${q}` : ""}${hash ? `#${hash}` : ""}`;

async function actorOr(cap: "data.edit" | "data.review", countryId: string): Promise<FpActor | string> {
  try {
    return await requireFp(cap, countryId);
  } catch (e) {
    return e instanceof FpAuthError ? e.message : "You don't have permission to do that.";
  }
}

export async function createAssessment(_prev: RoadmapState, f: FormData): Promise<RoadmapState> {
  const countryId = str(f, "countryId", 60);
  const actor = await actorOr("data.edit", countryId);
  if (typeof actor === "string") return { error: actor };
  const title = str(f, "title", 200);
  const roadmapDocumentId = opt(f, "roadmapDocumentId", 60);
  if (!title) return { error: "Give the assessment a title, e.g. the roadmap's name and year." };
  if (roadmapDocumentId) {
    const d = await prisma.fpSourceDocument.findUnique({ where: { id: roadmapDocumentId }, select: { countryId: true, deletedAt: true } });
    if (!d || d.deletedAt || (d.countryId && d.countryId !== countryId)) return { error: "Choose a roadmap document from this country's evidence library." };
  }
  const criteria = await prisma.fpRoadmapCriterion.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" }, select: { id: true } });
  const a = await prisma.$transaction(async (tx) => {
    const a = await tx.fpRoadmapAssessment.create({ data: { countryId, title, roadmapDocumentId, scores: { create: criteria.map((c) => ({ criterionId: c.id })) } } });
    await tx.fpValidationEvent.create({ data: { entityType: "FpRoadmapAssessment", entityId: a.id, action: "CREATE", actorId: actor.memberId, after: { title, roadmapDocumentId } } });
    return a;
  });
  await fpAudit(actor, { action: "CREATE", entityType: "FpRoadmapAssessment", entityId: a.id, newValue: { title, countryId, roadmapDocumentId } });
  revalidatePath(FP_BASE_PATH, "layout");
  redirect(page(a.id, `ok=${enc("Assessment created. Rate each criterion against the roadmap and link the evidence.")}`));
}

export async function saveScore(_prev: RoadmapState, f: FormData): Promise<RoadmapState> {
  const id = str(f, "scoreId", 60);
  const s = await prisma.fpRoadmapScore.findUnique({ where: { id }, include: { assessment: true, criterion: { select: { code: true } } } });
  if (!s) return { error: "Score not found." };
  const actor = await actorOr("data.edit", s.assessment.countryId);
  if (typeof actor === "string") return { error: actor };
  if (s.assessment.status !== "DRAFT") return { error: "Scores can only be changed while the assessment is a draft." };
  const ratingRaw = str(f, "rating", 30);
  const rating = (ratingRaw || null) as Maturity | null;
  if (rating && !MATURITY.some((m) => m.key === rating)) return { error: "Choose a rating." };
  const justification = opt(f, "justification", 4000);
  if (rating && !justification)
    return { error: rating === "NOT_EVIDENCED" ? "Say what was searched and why the evidence doesn't allow a rating." : "Justify the rating against the roadmap text." };
  const data = { rating, justification, weakness: opt(f, "weakness", 4000), implication: opt(f, "implication", 4000), improvement: opt(f, "improvement", 4000) };
  const seenAt = str(f, "seenAt", 40);
  const n = await prisma.$transaction(async (tx) => {
    const upd = await tx.fpRoadmapScore.updateMany({
      where: { id, ...(seenAt ? { updatedAt: new Date(seenAt) } : {}) },
      data: { ...data, assessorId: actor.memberId, assessedAt: new Date() },
    });
    if (upd.count !== 1) return 0;
    await tx.fpValidationEvent.create({
      data: { entityType: "FpRoadmapScore", entityId: id, action: "EDIT", actorId: actor.memberId, before: { rating: s.rating, justification: s.justification, weakness: s.weakness, implication: s.implication, improvement: s.improvement }, after: data },
    });
    return 1;
  });
  if (!n) return { error: `${s.criterion.code} was changed by someone else. Reload and check it again.` };
  await fpAudit(actor, { action: "UPDATE", entityType: "FpRoadmapScore", entityId: id, previousValue: { rating: s.rating }, newValue: data, detail: `${s.criterion.code} scored` });
  revalidatePath(FP_BASE_PATH, "layout");
  redirect(page(s.assessmentId, `ok=${enc(`${s.criterion.code} saved.`)}`, s.criterion.code));
}

export async function saveWeighting(_prev: RoadmapState, f: FormData): Promise<RoadmapState> {
  const id = str(f, "assessmentId", 60);
  const a = await prisma.fpRoadmapAssessment.findUnique({ where: { id }, include: { scores: { include: { criterion: { select: { code: true } } } } } });
  if (!a) return { error: "Assessment not found." };
  const actor = await actorOr("data.edit", a.countryId);
  if (typeof actor === "string") return { error: actor };
  if (a.status !== "DRAFT") return { error: "Weighting can only be changed while the assessment is a draft." };
  const enabled = f.getAll("weightingEnabled").includes("on");
  let data: { weightingEnabled: boolean; weightingRationale: string | null; weights: Record<string, number> | undefined };
  if (enabled) {
    const rationale = opt(f, "weightingRationale", 4000);
    if (!rationale) return { error: "Weighting needs a documented rationale: why some criteria count more, and who agreed it." };
    const w = parseWeights(a.scores.map((s) => s.criterion.code), (c) => str(f, `w_${c}`, 10));
    if (!w.ok) return { error: w.error };
    data = { weightingEnabled: true, weightingRationale: rationale, weights: w.weights };
  } else {
    data = { weightingEnabled: false, weightingRationale: null, weights: undefined };
  }
  await prisma.$transaction([
    prisma.fpRoadmapAssessment.update({ where: { id }, data: { weightingEnabled: data.weightingEnabled, weightingRationale: data.weightingRationale, weights: data.weights ?? Prisma.DbNull } }),
    prisma.fpValidationEvent.create({
      data: { entityType: "FpRoadmapAssessment", entityId: id, action: "EDIT", actorId: actor.memberId, reason: enabled ? `Weighting on: ${data.weightingRationale}` : "Weighting off", before: { weightingEnabled: a.weightingEnabled, weights: a.weights ?? null, weightingRationale: a.weightingRationale }, after: data },
    }),
  ]);
  await fpAudit(actor, { action: "UPDATE", entityType: "FpRoadmapAssessment", entityId: id, previousValue: { weightingEnabled: a.weightingEnabled, weights: a.weights }, newValue: data });
  revalidatePath(FP_BASE_PATH, "layout");
  redirect(page(id, `ok=${enc(enabled ? "Weighting saved. Both the unweighted and weighted averages are shown." : "Weighting switched off.")}`, "weighting"));
}

const MOVE_PAST: Record<AssessmentMove, string> = { SUBMIT: "sent for review", RETURN: "returned to draft", FINALISE: "finalised", REOPEN: "reopened" };

export async function moveAssessment(_prev: RoadmapState, f: FormData): Promise<RoadmapState> {
  const id = str(f, "assessmentId", 60);
  const move = str(f, "move", 10) as AssessmentMove;
  const reason = opt(f, "reason", 2000);
  if (!["SUBMIT", "RETURN", "FINALISE", "REOPEN"].includes(move)) return { error: "Choose an action." };
  const a = await prisma.fpRoadmapAssessment.findUnique({ where: { id }, include: { scores: { include: { criterion: { select: { code: true } } } } } });
  if (!a) return { error: "Assessment not found." };
  const actor = await actorOr(move === "SUBMIT" ? "data.edit" : "data.review", a.countryId);
  if (typeof actor === "string") return { error: actor };
  const next = assessmentMove(a.status, move, reason);
  if (!next.ok) return { error: next.error };
  if (move === "SUBMIT") {
    const problems = readinessProblems(a.scores.map((s) => ({ code: s.criterion.code, rating: s.rating, justification: s.justification, evidenceCount: 0 })));
    if (problems.length) return { error: problems.join(" ") };
  }
  if (move === "FINALISE") {
    const scoreIds = a.scores.map((s) => s.id);
    const touched = await prisma.fpValidationEvent.count({
      where: { actorId: actor.memberId, OR: [{ entityType: "FpRoadmapScore", entityId: { in: scoreIds } }, { entityType: "FpRoadmapAssessment", entityId: id, action: { in: ["CREATE", "EDIT"] } }] },
    });
    if (touched > 0 || a.scores.some((s) => s.assessorId === actor.memberId)) return { error: "You scored or edited this assessment, so another reviewer must finalise it." };
  }
  const upd = await prisma.$transaction(async (tx) => {
    const u = await tx.fpRoadmapAssessment.updateMany({ where: { id, status: a.status, updatedAt: a.updatedAt }, data: { status: next.status } });
    if (u.count !== 1) return 0;
    await tx.fpValidationEvent.create({ data: { entityType: "FpRoadmapAssessment", entityId: id, action: move, reason, actorId: actor.memberId, before: { status: a.status }, after: { status: next.status } } });
    return 1;
  });
  if (!upd) return { error: "The assessment was changed by someone else. Reload and try again." };
  await fpAudit(actor, { action: move === "FINALISE" ? "APPROVE" : "UPDATE", entityType: "FpRoadmapAssessment", entityId: id, previousValue: { status: a.status }, newValue: { status: next.status }, detail: `${a.title} ${MOVE_PAST[move]}${reason ? `: ${reason}` : ""}` });
  revalidatePath(FP_BASE_PATH, "layout");
  redirect(page(id, `ok=${enc(`Assessment ${MOVE_PAST[move]}.`)}`));
}
