"use server";

/**
 * Bulk upload: each uploaded file becomes a draft record whose fields are
 * filled, as far as possible, from the file itself (lib/hp-hub/extract.ts and
 * autofill.ts). Drafts are private until someone checks and publishes them,
 * and rights start as "Restricted / Unknown" on purpose.
 */
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { hpAudit, requireHp } from "../auth";
import { deriveMetadata } from "../autofill";
import { auditSnapshot, createDocument } from "../documents";
import { extractRaw } from "../extract";
import { ADMIN_MAX_BYTES, ADMIN_MIME_TYPES, checkFileMeta } from "../files";
import { deleteFile, openFile, verifyUpload } from "../storage";
import { buildDraftInput } from "./bulk-draft";
import { normaliseTitle } from "../discovery";

/** Files larger than this are catalogued from their name only. */
const READ_LIMIT = 60 * 1024 * 1024;

export interface BulkDraftResult {
  ok: boolean;
  id?: string;
  title?: string;
  filled?: string[];
  missing?: string[];
  duplicateOf?: { id: string; title: string };
  error?: string;
}

async function readAll(stream: ReadableStream<Uint8Array>, limit: number): Promise<Buffer | null> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export async function createDraftFromUpload(input: { fileUrl: string; fileName: string; countryId?: string }): Promise<BulkDraftResult> {
  let actor;
  try {
    actor = await requireHp("document.create");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const fileName = String(input.fileName ?? "").slice(0, 250);
  const meta = checkFileMeta({ name: fileName, size: 1, type: null }, { allowed: ADMIN_MIME_TYPES, maxBytes: ADMIN_MAX_BYTES });
  if (!meta.ok) return { ok: false, error: meta.error };
  const v = await verifyUpload(String(input.fileUrl ?? ""), { area: "documents", mime: meta.mime, maxBytes: ADMIN_MAX_BYTES });
  if (!v.ok) return { ok: false, error: v.error };
  const file = { storageProvider: v.file.provider, storagePath: v.file.path, fileName, fileType: v.file.contentType, fileSize: v.file.size };

  try {
    // Read the file and pull out what it says about itself.
    let raw: ReturnType<typeof extractRaw> = { text: "" };
    if (v.file.size <= READ_LIMIT) {
      const opened = await openFile(v.file.provider, v.file.path);
      const buf = opened ? await readAll(opened.stream, READ_LIMIT) : null;
      if (buf) raw = extractRaw(buf, meta.mime);
    }

    const [countries, types, themes, publishers] = await Promise.all([
      prisma.hpCountry.findMany({ orderBy: [{ isActive: "desc" }, { sortOrder: "asc" }], select: { id: true, name: true } }),
      prisma.hpDocumentType.findMany({ select: { id: true, name: true } }),
      prisma.hpTheme.findMany({ where: { isActive: true }, select: { id: true, name: true } }),
      prisma.hpPublisher.findMany({ select: { id: true, name: true, acronym: true } }),
    ]);
    const auto = deriveMetadata(raw, fileName, { countries, types, themes, publishers });

    const fallback = countries.find((c) => c.id === input.countryId)?.id;
    if (!countries.length || !types.length) {
      await deleteFile(file.storageProvider, file.storagePath);
      return { ok: false, error: "Set up at least one country and document type first." };
    }

    // A record with the same title (or the same file) may already exist.
    const sameTitle = await prisma.hpDocument.findMany({
      where: {
        OR: [
          { title: { equals: auto.title, mode: "insensitive" } },
          { AND: [{ fileName }, { fileSize: v.file.size }] },
        ],
      },
      select: { id: true, title: true },
      take: 1,
    });
    const duplicateOf =
      sameTitle[0] ??
      (await prisma.hpDocument
        .findMany({ where: { title: { contains: auto.title.slice(0, 40), mode: "insensitive" } }, select: { id: true, title: true }, take: 20 })
        .then((rows) => rows.find((r) => normaliseTitle(r.title) === normaliseTitle(auto.title))));

    const { parsed, missing } = buildDraftInput({ auto, refs: { countries, types }, fallbackCountryId: fallback, fileAuthor: raw.author, duplicateOf });
    if (!parsed.success) {
      console.error("[hp-hub] bulk autofill produced invalid input", parsed.error.issues);
      await deleteFile(file.storageProvider, file.storagePath);
      return { ok: false, error: "The details read from this file couldn't be saved. Add it with the manual form instead." };
    }

    const doc = await createDocument(parsed.data, { createdById: actor.memberId, file });
    await hpAudit(actor, {
      action: "CREATE",
      entityType: "HpDocument",
      entityId: doc.id,
      newValue: await auditSnapshot(doc.id),
      detail: `Bulk upload; auto-filled: ${auto.filled.join(", ") || "none"}`,
    });
    revalidatePath("/hp-hub/admin/documents");
    revalidatePath("/hp-hub/admin", "layout");
    return { ok: true, id: doc.id, title: parsed.data.title, filled: auto.filled, missing, duplicateOf };
  } catch (e) {
    console.error("[hp-hub] createDraftFromUpload failed", e);
    await deleteFile(file.storageProvider, file.storagePath);
    return { ok: false, error: "The draft couldn't be created. Please try this file again." };
  }
}
