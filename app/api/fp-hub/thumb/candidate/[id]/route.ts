import { fpDb as prisma } from "@/lib/fp-hub/db";
import { getFpActor } from "@/lib/fp-hub/auth";
import { DOC_TYPE_LABELS } from "@/lib/fp-hub/constants";
import { canAccessCountry } from "@/lib/fp-hub/permissions";
import { placeholderCover, readThumbnail, storeThumbnail } from "@/lib/fp-hub/thumbnails";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Cover image for a document in the review list. Made on first request, then kept. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getFpActor();
  if (!actor) return new Response("Sign in again.", { status: 401 });
  const { id } = await params;
  let c = await prisma.fpCandidate.findUnique({ where: { id } });
  if (!c || !canAccessCountry(actor.scope, c.countryId)) return new Response("Not found.", { status: 404 });
  // Made once; a failure (site down, store unavailable) is tried again after 6 hours.
  if (!c.thumbnailStatus || (c.thumbnailStatus === "FAILED" && Date.now() - c.updatedAt.getTime() > 6 * 3600_000)) {
    const t = await storeThumbnail(`cand-${c.id}`, c.url);
    c = await prisma.fpCandidate.update({ where: { id }, data: { thumbnailPath: t.path, thumbnailStatus: t.status } });
  }
  const img = c.thumbnailPath ? await readThumbnail(c.thumbnailPath) : null;
  if (img) return new Response(new Uint8Array(img.buf), { headers: { "Content-Type": img.contentType, "Cache-Control": "private, max-age=86400" } });
  return new Response(placeholderCover(c.title, DOC_TYPE_LABELS[c.docType] ?? "Document"), { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "private, max-age=3600" } });
}
