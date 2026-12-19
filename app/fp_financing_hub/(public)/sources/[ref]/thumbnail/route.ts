import { fpDb as prisma } from "@/lib/fp-hub/db";
import { DOC_TYPE_LABELS } from "@/lib/fp-hub/constants";
import { PUBLIC_DOC_WHERE, fpPublicAvailable } from "@/lib/fp-hub/public";
import { placeholderCover, readThumbnail, storeThumbnail } from "@/lib/fp-hub/thumbnails";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Cover image of a public document. Made from the source link on first request, then kept. */
export async function GET(_req: Request, { params }: { params: Promise<{ ref: string }> }) {
  if (!fpPublicAvailable()) return new Response("Not found.", { status: 404 });
  const { ref } = await params;
  if (!/^DOC-\d{1,8}$/.test(ref)) return new Response("Not found.", { status: 404 });
  let doc = await prisma.fpSourceDocument.findFirst({ where: { ref, ...PUBLIC_DOC_WHERE }, select: { id: true, title: true, docType: true, sourceUrl: true, thumbnailPath: true } });
  if (!doc) return new Response("Not found.", { status: 404 });
  if (!doc.thumbnailPath && doc.sourceUrl) {
    const t = await storeThumbnail(`doc-${ref}`, doc.sourceUrl);
    // "NONE" records that there is nothing to show, so it isn't tried on every view. Failures are retried later.
    if (t.status !== "FAILED") doc = await prisma.fpSourceDocument.update({ where: { id: doc.id }, data: { thumbnailPath: t.path ?? "NONE" }, select: { id: true, title: true, docType: true, sourceUrl: true, thumbnailPath: true } });
  }
  const img = doc.thumbnailPath && doc.thumbnailPath !== "NONE" ? await readThumbnail(doc.thumbnailPath) : null;
  if (img) return new Response(new Uint8Array(img.buf), { headers: { "Content-Type": img.contentType, "Cache-Control": "public, max-age=86400" } });
  return new Response(placeholderCover(doc.title, DOC_TYPE_LABELS[doc.docType] ?? "Document"), { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=3600" } });
}
