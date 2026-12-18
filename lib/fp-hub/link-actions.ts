"use server";

/** Link or unlink a validated evidence entry. Audited. */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { fpAudit, FpAuthError, requireFp } from "./auth";
import { FP_BASE_PATH } from "./constants";
import { isValidated, linkTarget, type LinkEntity } from "./link-queries";

const str = (f: FormData, k: string, max: number) => String(f.get(k) ?? "").trim().slice(0, max);
const ENTITIES: LinkEntity[] = ["ROADMAP_SCORE", "RECOMMENDATION", "STAKEHOLDER"];

function go(back: string, q: string): never {
  revalidatePath(FP_BASE_PATH, "layout");
  const [path, hash] = back.split("#");
  redirect(`${path}?${q}${hash ? `#${hash}` : ""}`);
}

async function target(f: FormData) {
  const entityType = str(f, "entityType", 30) as LinkEntity;
  const entityId = str(f, "entityId", 60);
  if (!ENTITIES.includes(entityType)) redirect(FP_BASE_PATH);
  const t = await linkTarget(entityType, entityId);
  if (!t) redirect(FP_BASE_PATH);
  try {
    const actor = await requireFp("data.edit", t.countryId);
    return { entityType, entityId, t, actor };
  } catch (e) {
    go(t.back, `err=${encodeURIComponent(e instanceof FpAuthError ? e.message : "Not allowed.")}`);
  }
}

export async function linkEvidence(f: FormData): Promise<void> {
  const { entityType, entityId, t, actor } = await target(f);
  const enc = encodeURIComponent;
  if (!t.editable) go(t.back, `err=${enc(`${t.label} is locked. Reopen it first.`)}`);
  const ref = str(f, "ref", 20).toUpperCase().replace(/^EV-?(\d+)$/, (_, n) => `EV-${n.padStart(5, "0")}`);
  const ex = await prisma.fpEvidenceExtract.findUnique({ where: { ref }, select: { id: true, ref: true, status: true, countryId: true } });
  if (!ex) go(t.back, `err=${enc(`No evidence entry ${ref || "(empty)"}.`)}`);
  if (!isValidated(ex.status)) go(t.back, `err=${enc(`${ex.ref} isn't validated yet. Only validated evidence can support an assessment, recommendation or stakeholder position.`)}`);
  if (ex.countryId && ex.countryId !== t.countryId) go(t.back, `err=${enc(`${ex.ref} belongs to another country.`)}`);
  const note = str(f, "note", 500) || null;
  try {
    await prisma.fpEvidenceLink.create({ data: { extractId: ex.id, entityType, entityId, note } });
  } catch {
    go(t.back, `err=${enc(`${ex.ref} is already linked.`)}`);
  }
  await fpAudit(actor, { action: "CREATE", entityType: "FpEvidenceLink", entityId, newValue: { extract: ex.ref, entityType, note }, detail: `Linked ${ex.ref} to ${t.label}` });
  go(t.back, `ok=${enc(`${ex.ref} linked to ${t.label}.`)}`);
}

export async function unlinkEvidence(f: FormData): Promise<void> {
  const { entityType, entityId, t, actor } = await target(f);
  if (!t.editable) go(t.back, `err=${encodeURIComponent(`${t.label} is locked. Reopen it first.`)}`);
  const linkId = str(f, "linkId", 60);
  const link = await prisma.fpEvidenceLink.findUnique({ where: { id: linkId }, include: { extract: { select: { ref: true } } } });
  if (!link || link.entityType !== entityType || link.entityId !== entityId) go(t.back, "");
  if (entityType === "STAKEHOLDER") {
    const st = await prisma.fpStakeholder.findUnique({ where: { id: entityId }, select: { positionBasis: true } });
    const remaining = await prisma.fpEvidenceLink.count({ where: { entityType, entityId, id: { not: linkId }, extract: { status: { in: ["APPROVED", "AMENDED"] } } } });
    if (st?.positionBasis === "DOCUMENTED" && remaining === 0)
      go(t.back, `err=${encodeURIComponent("This is the last evidence for a documented position. Change the basis to “Analytical hypothesis” first.")}`);
  }
  await prisma.fpEvidenceLink.delete({ where: { id: linkId } });
  await fpAudit(actor, { action: "DELETE", entityType: "FpEvidenceLink", entityId, previousValue: { extract: link.extract.ref, entityType, note: link.note }, detail: `Unlinked ${link.extract.ref} from ${t.label}` });
  go(t.back, `ok=${encodeURIComponent(`${link.extract.ref} unlinked.`)}`);
}
