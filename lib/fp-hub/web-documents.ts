/**
 * Creates a web-link document from a source found online (server-only helper,
 * used by online search and the discovery review list). The link's text is
 * read so it can be searched, extracted and asked about.
 */
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { fpAudit, type FpActor } from "./auth";
import { DOC_TYPE_LABELS } from "./constants";
import { linkTextFields } from "./evidence-actions";
import { withRef } from "./refs";

export interface WebDocInput {
  url: string;
  title: string;
  publisher: string | null;
  year: number | null;
  docType: string;
  countryId: string | null;
  notes: string;
  // Vetted by the acting administrator: analysed and shown as a public source.
  vetted: boolean;
  thumbnailPath?: string | null;
  origin: string;
}

export async function createWebDocument(actor: FpActor, input: WebDocInput) {
  const text = await linkTextFields(input.url);
  const doc = await withRef(
    "DOC",
    async () => (await prisma.fpSourceDocument.findFirst({ where: { ref: { startsWith: "DOC-" } }, orderBy: { ref: "desc" }, select: { ref: true } }))?.ref ?? null,
    (ref) =>
      prisma.fpSourceDocument.create({
        data: {
          ref,
          countryId: input.countryId,
          title: input.title.trim().slice(0, 500) || input.url,
          publisher: input.publisher?.trim().slice(0, 300) || null,
          publicationYear: input.year && input.year >= 1950 && input.year <= 2100 ? input.year : null,
          docType: (input.docType in DOC_TYPE_LABELS ? input.docType : "OTHER") as never,
          fileKind: "WEB_LINK",
          sourceUrl: input.url,
          // Found on the open web: not client material.
          confidential: false,
          publicListed: input.vetted,
          vettedAt: input.vetted ? new Date() : null,
          vettedById: input.vetted ? actor.memberId : null,
          thumbnailPath: input.thumbnailPath ?? null,
          notes: input.notes.slice(0, 4000),
          ...text,
          uploadedById: actor.memberId,
        },
      }),
  );
  await fpAudit(actor, {
    action: "CREATE",
    entityType: "FpSourceDocument",
    entityId: doc.id,
    newValue: { ref: doc.ref, title: doc.title, sourceUrl: input.url, countryId: input.countryId, origin: input.origin, vetted: input.vetted, textStatus: text.textStatus },
  });
  return doc;
}
