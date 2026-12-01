import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { openFile } from "@/lib/hp-hub/storage";
import { isPubliclyDownloadable, publicDocumentWhere } from "@/lib/hp-hub/visibility";

export const dynamic = "force-dynamic";

/**
 * Cover thumbnail (first page) of a published document. Served only when the
 * document's file is itself publicly downloadable, so restricted content
 * isn't shown through its cover.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const doc = await prisma.hpDocument.findFirst({
    where: publicDocumentWhere({ slug }),
    select: { status: true, accessType: true, permissionStatus: true, isSynthetic: true, storagePath: true, storageProvider: true, thumbnailPath: true },
  });
  if (!doc?.thumbnailPath || !doc.storageProvider || !isPubliclyDownloadable(doc)) {
    return new NextResponse("Not found", { status: 404 });
  }
  const file = await openFile(doc.storageProvider, doc.thumbnailPath).catch(() => null);
  if (!file) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(file.stream, {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(file.size),
      // Thumbnails change rarely; the URL carries a version (?v=) when they do.
      "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
