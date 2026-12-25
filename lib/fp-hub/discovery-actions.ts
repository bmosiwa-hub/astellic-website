"use server";

/**
 * Vetting: an administrator decides which evidence the hub may analyse.
 * Found online: accept (becomes vetted evidence) or reject (hidden, never
 * suggested again). Uploaded or added by hand: approve or withdraw.
 */
import { revalidatePath } from "next/cache";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { fpAudit, requireFp } from "./auth";
import { FP_BASE_PATH, FP_PUBLIC_PATH, LOADED_TOPIC } from "./constants";
import { storeThumbnail } from "./thumbnails";
import { createWebDocument } from "./web-documents";

export type DecisionResult = { ok: true; ref?: string; id?: string } | { ok: false; error: string };

export async function acceptCandidate(id: string): Promise<DecisionResult> {
  const c = await prisma.fpCandidate.findUnique({ where: { id: String(id) } });
  if (!c) return { ok: false, error: "That document is no longer in the list." };
  let actor;
  try {
    actor = await requireFp("evidence.vet", c.countryId);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  if (c.status !== "PENDING") return { ok: false, error: `Already ${c.status.toLowerCase()}.` };
  // Claim it first so two reviewers can't accept it twice.
  const claimed = await prisma.fpCandidate.updateMany({ where: { id: c.id, status: "PENDING" }, data: { status: "ACCEPTED", decidedById: actor.memberId, decidedAt: new Date() } });
  if (!claimed.count) return { ok: false, error: "Someone else just decided on this document." };
  try {
    const existing = await prisma.fpSourceDocument.findFirst({ where: { sourceUrl: c.url, deletedAt: null } });
    let thumb = c.thumbnailPath;
    if (!thumb && c.thumbnailStatus !== "NONE") thumb = (await storeThumbnail(`cand-${c.id}`, c.url)).path;
    const doc = existing
      ? await prisma.fpSourceDocument.update({ where: { id: existing.id }, data: { ...(existing.confidential ? {} : { publicListed: true, vettedAt: new Date(), vettedById: actor.memberId }), thumbnailPath: existing.thumbnailPath ?? thumb } })
      : await createWebDocument(actor, {
          url: c.url,
          title: c.title,
          publisher: c.publisher,
          year: c.year,
          docType: c.docType,
          countryId: c.countryId,
          notes: `${c.topic === LOADED_TOPIC ? "Added from a loaded list" : `Found by automatic search${c.topic ? ` (${c.topic})` : ""}`} and accepted by ${actor.name} on ${new Date().toISOString().slice(0, 10)}. Title, publisher and year come from ${c.topic === LOADED_TOPIC ? "that list" : "search results"}: check them against the document.`,
          vetted: true,
          thumbnailPath: thumb,
          origin: "discovery",
        });
    await prisma.fpCandidate.update({ where: { id: c.id }, data: { documentId: doc.id } });
    await fpAudit(actor, { action: "UPDATE", entityType: "FpCandidate", entityId: c.id, detail: `Accepted ${c.url} as ${doc.ref} (vetted)` });
    revalidatePath(FP_BASE_PATH, "layout");
    revalidatePath(FP_PUBLIC_PATH);
    return { ok: true, ref: doc.ref, id: doc.id };
  } catch (err) {
    console.error("[fp-hub/discovery] accept failed", err);
    await prisma.fpCandidate.update({ where: { id: c.id }, data: { status: "PENDING", decidedById: null, decidedAt: null } });
    return { ok: false, error: "Couldn't add the document. Try again." };
  }
}

export async function rejectCandidate(id: string): Promise<DecisionResult> {
  const c = await prisma.fpCandidate.findUnique({ where: { id: String(id) } });
  if (!c) return { ok: false, error: "That document is no longer in the list." };
  let actor;
  try {
    actor = await requireFp("evidence.vet", c.countryId);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const done = await prisma.fpCandidate.updateMany({
    where: { id: c.id, status: "PENDING" },
    data: { status: "REJECTED", decidedById: actor.memberId, decidedAt: new Date() },
  });
  if (!done.count) return { ok: false, error: "Someone else just decided on this document." };
  await fpAudit(actor, { action: "UPDATE", entityType: "FpCandidate", entityId: c.id, detail: `Rejected ${c.url}` });
  revalidatePath(`${FP_BASE_PATH}/discovery`);
  return { ok: true };
}

/** Puts a rejected document back in the list. */
export async function undoReject(id: string): Promise<DecisionResult> {
  const c = await prisma.fpCandidate.findUnique({ where: { id: String(id) } });
  if (!c) return { ok: false, error: "That document is no longer in the hub." };
  let actor;
  try {
    actor = await requireFp("evidence.vet", c.countryId);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const done = await prisma.fpCandidate.updateMany({ where: { id: c.id, status: "REJECTED" }, data: { status: "PENDING", decidedById: null, decidedAt: null, rejectReason: null } });
  if (!done.count) return { ok: false, error: "That document isn't rejected any more." };
  await fpAudit(actor, { action: "UPDATE", entityType: "FpCandidate", entityId: c.id, detail: `Put back in the list after rejection: ${c.url}` });
  revalidatePath(`${FP_BASE_PATH}/discovery`);
  return { ok: true };
}

/** Approves a library document for analysis, or withdraws it. Insights citing withdrawn evidence leave the public hub at once. */
export async function vetDocument(id: string, approve: boolean): Promise<DecisionResult> {
  const doc = await prisma.fpSourceDocument.findUnique({ where: { id: String(id) } });
  if (!doc || doc.deletedAt) return { ok: false, error: "That document is no longer in the hub." };
  let actor;
  try {
    actor = await requireFp("evidence.vet", doc.countryId);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  if (approve && doc.confidential) return { ok: false, error: "Marked confidential, so it can't feed public insights. Untick Confidential under Edit details first if that's wrong." };
  await prisma.fpSourceDocument.update({
    where: { id: doc.id },
    data: approve ? { vettedAt: new Date(), vettedById: actor.memberId, publicListed: true } : { vettedAt: null, vettedById: null, publicListed: false },
  });
  await fpAudit(actor, { action: "UPDATE", entityType: "FpSourceDocument", entityId: doc.id, detail: approve ? `Vetted ${doc.ref} for analysis` : `Withdrew ${doc.ref} from analysis` });
  revalidatePath(FP_BASE_PATH, "layout");
  revalidatePath(FP_PUBLIC_PATH, "layout");
  return { ok: true, ref: doc.ref, id: doc.id };
}

export async function vetDocumentForm(f: FormData): Promise<void> {
  await vetDocument(String(f.get("id") ?? ""), f.get("on") === "1");
}
