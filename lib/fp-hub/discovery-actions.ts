"use server";

/**
 * Review list for documents found by discovery: accept (into the library and
 * the public site) or reject (hidden, and never suggested again).
 */
import { revalidatePath } from "next/cache";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { fpAudit, requireFp } from "./auth";
import { FP_BASE_PATH, FP_PUBLIC_PATH } from "./constants";
import { storeThumbnail } from "./thumbnails";
import { createWebDocument } from "./web-documents";

export type DecisionResult = { ok: true; ref?: string; id?: string } | { ok: false; error: string };

export async function acceptCandidate(id: string): Promise<DecisionResult> {
  const c = await prisma.fpCandidate.findUnique({ where: { id: String(id) } });
  if (!c) return { ok: false, error: "That document is no longer in the list." };
  let actor;
  try {
    actor = await requireFp("data.review", c.countryId);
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
      ? await prisma.fpSourceDocument.update({ where: { id: existing.id }, data: { publicListed: !existing.confidential, thumbnailPath: existing.thumbnailPath ?? thumb } })
      : await createWebDocument(actor, {
          url: c.url,
          title: c.title,
          publisher: c.publisher,
          year: c.year,
          docType: c.docType,
          countryId: c.countryId,
          notes: `Found by ${c.topic ? `automatic search (${c.topic})` : "automatic search"} and accepted by ${actor.name} on ${new Date().toISOString().slice(0, 10)}. Title, publisher and year come from search results: check them against the document.`,
          publicListed: true,
          thumbnailPath: thumb,
          origin: "discovery",
        });
    await prisma.fpCandidate.update({ where: { id: c.id }, data: { documentId: doc.id } });
    await fpAudit(actor, { action: "UPDATE", entityType: "FpCandidate", entityId: c.id, detail: `Accepted ${c.url} as ${doc.ref} (public)` });
    revalidatePath(FP_BASE_PATH, "layout");
    revalidatePath(FP_PUBLIC_PATH);
    return { ok: true, ref: doc.ref, id: doc.id };
  } catch (err) {
    console.error("[fp-hub/discovery] accept failed", err);
    await prisma.fpCandidate.update({ where: { id: c.id }, data: { status: "PENDING", decidedById: null, decidedAt: null } });
    return { ok: false, error: "Couldn't add the document. Try again." };
  }
}

export async function rejectCandidate(id: string, reason: string): Promise<DecisionResult> {
  const c = await prisma.fpCandidate.findUnique({ where: { id: String(id) } });
  if (!c) return { ok: false, error: "That document is no longer in the list." };
  let actor;
  try {
    actor = await requireFp("data.review", c.countryId);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const done = await prisma.fpCandidate.updateMany({
    where: { id: c.id, status: "PENDING" },
    data: { status: "REJECTED", decidedById: actor.memberId, decidedAt: new Date(), rejectReason: String(reason ?? "").trim().slice(0, 500) || null },
  });
  if (!done.count) return { ok: false, error: "Someone else just decided on this document." };
  await fpAudit(actor, { action: "UPDATE", entityType: "FpCandidate", entityId: c.id, detail: `Rejected ${c.url}${reason ? `: ${reason.slice(0, 200)}` : ""}` });
  revalidatePath(`${FP_BASE_PATH}/discovery`);
  return { ok: true };
}

/** Shows or hides a library document on the public site (never a confidential one). */
export async function setPublicListing(f: FormData): Promise<void> {
  const id = String(f.get("id") ?? "");
  const on = f.get("on") === "1";
  const doc = await prisma.fpSourceDocument.findUnique({ where: { id } });
  if (!doc || doc.deletedAt) return;
  const actor = await requireFp("data.review", doc.countryId);
  if (on && doc.confidential) return;
  await prisma.fpSourceDocument.update({ where: { id }, data: { publicListed: on } });
  await fpAudit(actor, { action: "UPDATE", entityType: "FpSourceDocument", entityId: id, detail: on ? "Shown on the public site" : "Removed from the public site" });
  revalidatePath(`${FP_BASE_PATH}/documents/${id}`);
  revalidatePath(FP_PUBLIC_PATH);
}
