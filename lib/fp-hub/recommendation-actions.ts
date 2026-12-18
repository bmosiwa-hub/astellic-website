"use server";

/**
 * Recommendations register: create, edit (draft or under review only) and
 * move through the workflow. Validation needs another reviewer and linked,
 * validated evidence. All changes are in the validation history and audit log.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { fpAudit, FpAuthError, requireFp, type FpActor } from "./auth";
import { FP_BASE_PATH, RECOMMENDATION_AREAS } from "./constants";
import { validatedCount } from "./link-queries";
import { EDITOR_MOVES, LEVEL_LABELS, REC_STATUS_LABELS, recEditable, recMove, TIMEFRAME_LABELS, type RecMove, type RecStatus } from "./recommendations";
import { withRef } from "./refs";

export interface RecState {
  error?: string;
}
const str = (f: FormData, k: string, max: number) => String(f.get(k) ?? "").trim().slice(0, max);
const opt = (f: FormData, k: string, max: number) => str(f, k, max) || null;
const enc = encodeURIComponent;

async function actorOr(cap: "data.edit" | "data.review", countryId: string): Promise<FpActor | string> {
  try {
    return await requireFp(cap, countryId);
  } catch (e) {
    return e instanceof FpAuthError ? e.message : "You don't have permission to do that.";
  }
}

export async function saveRecommendation(_prev: RecState, f: FormData): Promise<RecState> {
  const id = opt(f, "id", 60);
  const existing = id ? await prisma.fpRecommendation.findUnique({ where: { id } }) : null;
  if (id && !existing) return { error: "Recommendation not found." };
  const countryId = existing?.countryId ?? str(f, "countryId", 60);
  const actor = await actorOr("data.edit", countryId);
  if (typeof actor === "string") return { error: actor };
  if (existing && !recEditable(existing.status)) return { error: `${existing.ref} is ${REC_STATUS_LABELS[existing.status].toLowerCase()}. A reviewer must reopen it before it can be edited.` };

  const area = str(f, "area", 60);
  if (!(area in RECOMMENDATION_AREAS)) return { error: "Choose the recommendation area." };
  const problem = str(f, "problem", 4000);
  const action = str(f, "action", 4000);
  if (!problem || !action) return { error: "State the problem and the recommended action." };
  const level = (k: string) => {
    const v = str(f, k, 10);
    return v in LEVEL_LABELS ? (v as "HIGH" | "MEDIUM" | "LOW") : null;
  };
  const timeframe = str(f, "timeframe", 10);
  const ownerId = opt(f, "ownerId", 60);
  if (ownerId && !(await prisma.fpMember.findUnique({ where: { id: ownerId } }))) return { error: "Choose a valid owner." };
  const data = {
    area: area as never,
    problem,
    action,
    rationale: opt(f, "rationale", 4000),
    responsibleInstitution: opt(f, "responsibleInstitution", 300),
    supportingInstitutions: opt(f, "supportingInstitutions", 500),
    financingImplications: opt(f, "financingImplications", 4000),
    advocacyEntryPoint: opt(f, "advocacyEntryPoint", 2000),
    politicalFeasibility: level("politicalFeasibility"),
    technicalFeasibility: level("technicalFeasibility"),
    financialRealism: level("financialRealism"),
    equityImplications: opt(f, "equityImplications", 2000),
    timeframe: timeframe in TIMEFRAME_LABELS ? timeframe : null,
    risks: opt(f, "risks", 2000),
    successIndicator: opt(f, "successIndicator", 1000),
    priority: level("priority"),
    ownerId,
  };

  if (existing) {
    const n = await prisma.$transaction(async (tx) => {
      // Editing something under review sends it back to draft: the reviewer must see the new text.
      const status: RecStatus = "DRAFT";
      const u = await tx.fpRecommendation.updateMany({ where: { id: existing.id, updatedAt: existing.updatedAt }, data: { ...data, status } });
      if (u.count !== 1) return 0;
      await tx.fpValidationEvent.create({ data: { entityType: "FpRecommendation", entityId: existing.id, action: "EDIT", actorId: actor.memberId, before: JSON.parse(JSON.stringify(existing)), after: { ...data, status } } });
      return 1;
    });
    if (!n) return { error: `${existing.ref} was changed by someone else. Reload and try again.` };
    await fpAudit(actor, { action: "UPDATE", entityType: "FpRecommendation", entityId: existing.id, previousValue: existing, newValue: data });
    revalidatePath(FP_BASE_PATH, "layout");
    redirect(`${FP_BASE_PATH}/recommendations/${existing.id}?ok=${enc(`${existing.ref} saved as a draft.`)}`);
  }

  const rec = await withRef(
    "REC",
    async () => (await prisma.fpRecommendation.findFirst({ where: { ref: { startsWith: "REC-" } }, orderBy: { ref: "desc" }, select: { ref: true } }))?.ref ?? null,
    (ref) =>
      prisma.$transaction(async (tx) => {
        const r = await tx.fpRecommendation.create({ data: { ...data, ref, countryId } });
        await tx.fpValidationEvent.create({ data: { entityType: "FpRecommendation", entityId: r.id, action: "CREATE", actorId: actor.memberId, after: data } });
        return r;
      }),
  );
  await fpAudit(actor, { action: "CREATE", entityType: "FpRecommendation", entityId: rec.id, newValue: { ref: rec.ref, ...data } });
  revalidatePath(FP_BASE_PATH, "layout");
  redirect(`${FP_BASE_PATH}/recommendations/${rec.id}?ok=${enc(`${rec.ref} created. Link the evidence it rests on, then send it for review.`)}`);
}

const PAST: Record<RecMove, string> = { SUBMIT: "sent for review", RETURN: "returned to draft", VALIDATE: "validated", SHARE: "marked as shared with stakeholders", ADOPT: "marked as adopted", DROP: "dropped", REOPEN: "reopened" };

export async function moveRecommendation(_prev: RecState, f: FormData): Promise<RecState> {
  const id = str(f, "id", 60);
  const move = str(f, "move", 10) as RecMove;
  const reason = opt(f, "reason", 2000);
  if (!(move in PAST)) return { error: "Choose an action." };
  const r = await prisma.fpRecommendation.findUnique({ where: { id } });
  if (!r) return { error: "Recommendation not found." };
  const actor = await actorOr(EDITOR_MOVES.includes(move) ? "data.edit" : "data.review", r.countryId);
  if (typeof actor === "string") return { error: actor };
  const authors = await prisma.fpValidationEvent.findMany({ where: { entityType: "FpRecommendation", entityId: id, action: { in: ["CREATE", "EDIT"] } }, select: { actorId: true } });
  const next = recMove(r.status, move, { reason, validatedEvidence: await validatedCount("RECOMMENDATION", id), involved: authors.some((a) => a.actorId === actor.memberId) });
  if (!next.ok) return { error: next.error };
  const n = await prisma.$transaction(async (tx) => {
    const u = await tx.fpRecommendation.updateMany({ where: { id, status: r.status, updatedAt: r.updatedAt }, data: { status: next.status } });
    if (u.count !== 1) return 0;
    await tx.fpValidationEvent.create({ data: { entityType: "FpRecommendation", entityId: id, action: move, reason, actorId: actor.memberId, before: { status: r.status }, after: { status: next.status } } });
    return 1;
  });
  if (!n) return { error: `${r.ref} was changed by someone else. Reload and try again.` };
  await fpAudit(actor, { action: move === "VALIDATE" ? "APPROVE" : "UPDATE", entityType: "FpRecommendation", entityId: id, previousValue: { status: r.status }, newValue: { status: next.status }, detail: `${r.ref} ${PAST[move]}${reason ? `: ${reason}` : ""}` });
  revalidatePath(FP_BASE_PATH, "layout");
  redirect(`${FP_BASE_PATH}/recommendations/${id}?ok=${enc(`${r.ref} ${PAST[move]}.`)}`);
}
