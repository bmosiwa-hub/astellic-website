"use server";

/**
 * Adds a source found by online search to the evidence library, as a web-link
 * document marked public (it was found on the open web). Its text is read from
 * the link so it can be searched, extracted and asked about. Nothing becomes
 * evidence until someone records and reviews it.
 */
import { revalidatePath } from "next/cache";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { fpAudit, requireFp } from "./auth";
import { DOC_TYPE_LABELS, FP_BASE_PATH } from "./constants";
import { linkTextFields } from "./evidence-actions";
import { withRef } from "./refs";

export interface AddFoundInput {
  url: string;
  title: string;
  publisher: string;
  year: string;
  docType: string;
  countryId: string | null;
  request: string;
}

export type AddFoundResult = { ok: true; id: string; ref: string; textStatus: string; existed: boolean } | { ok: false; error: string };

export async function addFoundSource(input: AddFoundInput): Promise<AddFoundResult> {
  const url = String(input.url ?? "").trim().slice(0, 2000);
  if (!/^https?:\/\/[^\s]+$/i.test(url)) return { ok: false, error: "That link isn't valid." };
  const countryId = input.countryId ? String(input.countryId) : null;
  let actor;
  try {
    actor = await requireFp("evidence.upload", countryId);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const dup = await prisma.fpSourceDocument.findFirst({ where: { sourceUrl: url, deletedAt: null }, select: { id: true, ref: true, textStatus: true } });
  if (dup) return { ok: true, id: dup.id, ref: dup.ref, textStatus: dup.textStatus ?? "NONE", existed: true };

  const year = /^(19|20)\d{2}$/.test(String(input.year ?? "").trim()) ? Number(input.year) : null;
  const text = await linkTextFields(url);
  const doc = await withRef(
    "DOC",
    async () => (await prisma.fpSourceDocument.findFirst({ where: { ref: { startsWith: "DOC-" } }, orderBy: { ref: "desc" }, select: { ref: true } }))?.ref ?? null,
    (ref) =>
      prisma.fpSourceDocument.create({
        data: {
          ref,
          countryId,
          title: String(input.title ?? "").trim().slice(0, 500) || url,
          publisher: String(input.publisher ?? "").trim().slice(0, 300) || null,
          publicationYear: year,
          docType: (String(input.docType) in DOC_TYPE_LABELS ? input.docType : "OTHER") as never,
          fileKind: "WEB_LINK",
          sourceUrl: url,
          // Found on the open web: not client material.
          confidential: false,
          notes: `Found by online search on ${new Date().toISOString().slice(0, 10)} for: "${String(input.request ?? "").slice(0, 500)}". Title, publisher and year come from the search results: check them against the document.`,
          ...text,
          uploadedById: actor.memberId,
        },
      }),
  );
  await fpAudit(actor, {
    action: "CREATE",
    entityType: "FpSourceDocument",
    entityId: doc.id,
    newValue: { ref: doc.ref, title: doc.title, sourceUrl: url, countryId, origin: "online search", textStatus: text.textStatus },
  });
  revalidatePath(FP_BASE_PATH, "layout");
  return { ok: true, id: doc.id, ref: doc.ref, textStatus: text.textStatus, existed: false };
}
