"use server";

/**
 * Adds a source found by online search to the evidence library, as a web-link
 * document marked public (it was found on the open web). Its text is read from
 * the link. Nothing becomes evidence until someone records and reviews it.
 */
import { revalidatePath } from "next/cache";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { requireFp } from "./auth";
import { FP_BASE_PATH } from "./constants";
import { createWebDocument } from "./web-documents";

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
  const doc = await createWebDocument(actor, {
    url,
    title: String(input.title ?? ""),
    publisher: String(input.publisher ?? "") || null,
    year: /^(19|20)\d{2}$/.test(String(input.year ?? "").trim()) ? Number(input.year) : null,
    docType: String(input.docType ?? ""),
    countryId,
    notes: `Found by online search on ${new Date().toISOString().slice(0, 10)} for: "${String(input.request ?? "").slice(0, 500)}". Title, publisher and year come from the search results: check them against the document.`,
    publicListed: false,
    origin: "online search",
  });
  revalidatePath(FP_BASE_PATH, "layout");
  return { ok: true, id: doc.id, ref: doc.ref, textStatus: doc.textStatus ?? "NONE", existed: false };
}
