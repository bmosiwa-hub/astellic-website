import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { getFpActor } from "@/lib/fp-hub/auth";
import { checkFile, FP_MAX_BYTES, FP_MIME_TYPES } from "@/lib/fp-hub/files";
import { can } from "@/lib/fp-hub/permissions";
import { fpBlobToken, fpUploadPrefix } from "@/lib/fp-hub/storage";

export const dynamic = "force-dynamic";

/**
 * Issues a short-lived, single-file token so the browser uploads straight to
 * private storage. Members with evidence.upload only. The token pins type and
 * size; the document's server action re-checks the stored file (location,
 * size, signature) before any record points at it.
 */
export async function POST(req: Request) {
  const token = fpBlobToken();
  if (!token) return NextResponse.json({ error: "File storage is not configured." }, { status: 503 });
  let body: HandleUploadBody;
  try {
    body = (await req.json()) as HandleUploadBody;
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  try {
    const json = await handleUpload({
      body,
      request: req,
      token,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const actor = await getFpActor();
        if (!actor || !can(actor.role, "evidence.upload")) throw new Error("Not authorised");
        let payload: { name?: string; size?: number } = {};
        try {
          payload = JSON.parse(clientPayload ?? "{}");
        } catch {
          /* checked below */
        }
        if (!pathname.startsWith(fpUploadPrefix())) throw new Error("Invalid upload path");
        const check = checkFile({ name: payload.name ?? pathname, size: Number(payload.size) || 1 });
        if (!check.ok) throw new Error(check.error);
        return { allowedContentTypes: FP_MIME_TYPES, maximumSizeInBytes: FP_MAX_BYTES, addRandomSuffix: true };
      },
      onUploadCompleted: async () => {},
    });
    return NextResponse.json(json);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Upload failed" }, { status: 400 });
  }
}
