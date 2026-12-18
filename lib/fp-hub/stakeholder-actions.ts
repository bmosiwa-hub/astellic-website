"use server";

/**
 * Stakeholder register. Positions are either documented (validated evidence
 * linked) or labelled as analytical hypotheses. Every change is kept in the
 * history and audit log.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { fpAudit, FpAuthError, requireFp, type FpActor } from "./auth";
import { FP_BASE_PATH } from "./constants";
import { validatedCount } from "./link-queries";
import { basisProblem, BASIS_LABELS, CATEGORY_LABELS, POSITION_LABELS, readScale } from "./stakeholders";

export interface StState {
  error?: string;
}
const str = (f: FormData, k: string, max: number) => String(f.get(k) ?? "").trim().slice(0, max);
const opt = (f: FormData, k: string, max: number) => str(f, k, max) || null;

async function actorOr(countryId: string): Promise<FpActor | string> {
  try {
    return await requireFp("data.edit", countryId);
  } catch (e) {
    return e instanceof FpAuthError ? e.message : "You don't have permission to do that.";
  }
}

export async function saveStakeholder(_prev: StState, f: FormData): Promise<StState> {
  const id = opt(f, "id", 60);
  const existing = id ? await prisma.fpStakeholder.findUnique({ where: { id } }) : null;
  if (id && !existing) return { error: "Stakeholder not found." };
  const countryId = existing?.countryId ?? str(f, "countryId", 60);
  const actor = await actorOr(countryId);
  if (typeof actor === "string") return { error: actor };

  const name = str(f, "name", 200);
  const category = str(f, "category", 40);
  if (!name) return { error: "Give the stakeholder's name or role." };
  if (!(category in CATEGORY_LABELS)) return { error: "Choose a category." };
  const inf = readScale(str(f, "influence", 2));
  const int = readScale(str(f, "interest", 2));
  if (!inf.ok || !int.ok) return { error: "Influence and interest are rated 1 to 5, or left empty if not yet assessed." };
  const position = str(f, "position", 20) || null;
  if (position && !(position in POSITION_LABELS)) return { error: "Choose a position." };
  const basis = str(f, "positionBasis", 30) || "UNKNOWN";
  if (!(basis in BASIS_LABELS)) return { error: "Choose the basis for the position." };
  const problem = basisProblem(basis, position, existing ? await validatedCount("STAKEHOLDER", existing.id) : 0);
  if (problem) return { error: existing ? problem : `${problem} Save it first, then link the evidence.` };

  const data = {
    name,
    institution: opt(f, "institution", 200),
    category: category as never,
    mandate: opt(f, "mandate", 2000),
    decisionAuthority: opt(f, "decisionAuthority", 2000),
    influence: inf.value,
    interest: int.value,
    position,
    positionBasis: basis as never,
    incentives: opt(f, "incentives", 2000),
    barriers: opt(f, "barriers", 2000),
    opportunities: opt(f, "opportunities", 2000),
    advocacyRelevance: opt(f, "advocacyRelevance", 2000),
    engagementStrategy: opt(f, "engagementStrategy", 2000),
    confidential: f.getAll("confidential").includes("on"),
  };

  let sid: string;
  if (existing) {
    const n = await prisma.$transaction(async (tx) => {
      const u = await tx.fpStakeholder.updateMany({ where: { id: existing.id, updatedAt: existing.updatedAt }, data });
      if (u.count !== 1) return 0;
      await tx.fpValidationEvent.create({ data: { entityType: "FpStakeholder", entityId: existing.id, action: "EDIT", actorId: actor.memberId, before: JSON.parse(JSON.stringify(existing)), after: data } });
      return 1;
    });
    if (!n) return { error: `${existing.name} was changed by someone else. Reload and try again.` };
    await fpAudit(actor, { action: "UPDATE", entityType: "FpStakeholder", entityId: existing.id, previousValue: existing, newValue: data });
    sid = existing.id;
  } else {
    const s = await prisma.$transaction(async (tx) => {
      const s = await tx.fpStakeholder.create({ data: { ...data, countryId } });
      await tx.fpValidationEvent.create({ data: { entityType: "FpStakeholder", entityId: s.id, action: "CREATE", actorId: actor.memberId, after: data } });
      return s;
    });
    await fpAudit(actor, { action: "CREATE", entityType: "FpStakeholder", entityId: s.id, newValue: data });
    sid = s.id;
  }
  revalidatePath(FP_BASE_PATH, "layout");
  redirect(`${FP_BASE_PATH}/stakeholders/${sid}?ok=${encodeURIComponent(`${name} saved.`)}`);
}
