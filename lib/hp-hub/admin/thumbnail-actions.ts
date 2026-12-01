"use server";

/**
 * Document cover thumbnails. The first page is drawn in an admin's browser
 * (lib/hp-hub/pdf-thumbnail.ts) and sent here as a small JPEG, which is
 * checked and stored. Public pages show it only for documents whose file is
 * publicly downloadable.
 */
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireHp } from "../auth";
import { deleteFile, putThumbnail, STORAGE_PROVIDER } from "../storage";

const MAX_BYTES = 400 * 1024;

export async function saveThumbnail(documentId: string, dataUrl: string): Promise<{ ok: boolean; error?: string }> {
  try {
    await requireHp("document.create");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl ?? ""));
  if (!m) return { ok: false, error: "Not a JPEG image." };
  const jpeg = Buffer.from(m[1], "base64");
  if (jpeg.length < 500 || jpeg.length > MAX_BYTES || jpeg[0] !== 0xff || jpeg[1] !== 0xd8 || jpeg[2] !== 0xff) {
    return { ok: false, error: "The thumbnail image isn't valid." };
  }
  const doc = await prisma.hpDocument.findUnique({ where: { id: String(documentId) }, select: { id: true, slug: true, thumbnailPath: true } });
  if (!doc) return { ok: false, error: "Document not found." };

  try {
    const stored = await putThumbnail(doc.id, jpeg);
    await prisma.hpDocument.update({ where: { id: doc.id }, data: { thumbnailPath: stored.path } });
    if (doc.thumbnailPath) await deleteFile(STORAGE_PROVIDER, doc.thumbnailPath);
  } catch (err) {
    console.error("[hp-hub] saveThumbnail failed", err);
    return { ok: false, error: "The thumbnail couldn't be saved." };
  }
  revalidatePath("/hp-hub", "layout");
  return { ok: true };
}
