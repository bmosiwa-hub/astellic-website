import { NextRequest, NextResponse } from "next/server";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { fpAudit, getFpActor } from "@/lib/fp-hub/auth";
import { safeFileName } from "@/lib/fp-hub/files";
import { canAccessCountry } from "@/lib/fp-hub/permissions";
import { openStored } from "@/lib/fp-hub/storage";

export const dynamic = "force-dynamic";

/** Streams a stored evidence file after checking the member's access to its country. */
export async function GET(req: NextRequest) {
  const actor = await getFpActor();
  if (!actor) return new NextResponse("Unauthorised", { status: 401 });
  const id = req.nextUrl.searchParams.get("id") ?? "";
  const doc = await prisma.fpSourceDocument.findUnique({
    where: { id },
    select: { id: true, ref: true, countryId: true, storagePath: true, fileName: true, mimeType: true, deletedAt: true },
  });
  // Same response for "missing" and "not yours", so ids can't be probed.
  if (!doc || doc.deletedAt || !doc.storagePath || !canAccessCountry(actor.scope, doc.countryId)) return new NextResponse("Not found", { status: 404 });
  const file = await openStored(doc.storagePath).catch(() => null);
  if (!file) return new NextResponse("The file could not be read from storage.", { status: 503 });
  await fpAudit(actor, { action: "EXPORT", entityType: "FpSourceDocument", entityId: doc.id, detail: `File opened: ${doc.ref}` });
  const type = doc.mimeType || "application/octet-stream";
  const name = safeFileName(doc.fileName || doc.ref);
  return new NextResponse(file.stream, {
    headers: {
      "Content-Type": type,
      "Content-Length": String(file.size),
      "Content-Disposition": `${type === "application/pdf" ? "inline" : "attachment"}; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
      "Content-Security-Policy": "sandbox",
    },
  });
}
