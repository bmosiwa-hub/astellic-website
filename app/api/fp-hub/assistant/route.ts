import { NextRequest, NextResponse } from "next/server";
import { AiRunError, ImportError, assistantEvidence, assistantFile, assistantWork, recordVisit, searchBrief } from "@/lib/fp-hub/assistant";
import { assistantAuthorised } from "@/lib/fp-hub/assistant-key";
import { MAX_IMPORT_BYTES } from "@/lib/fp-hub/import-format";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * For the scheduled task in the Claude app (scripts/fp-hub/assistant.mjs).
 * GET            what needs doing        GET ?item=…  the evidence for one item
 * GET ?search=1  the weekly search       POST         check a file; ?save=1 also saves it as drafts or unvetted sources
 */
const noStore = { "Cache-Control": "private, no-store" };
const text = (t: string, status = 200) => new NextResponse(t, { status, headers: { ...noStore, "Content-Type": "text/plain; charset=utf-8" } });

async function handle(req: NextRequest, run: () => Promise<NextResponse>): Promise<NextResponse> {
  if (!assistantAuthorised(req.headers.get("authorization"))) return text("Not authorised.", 401);
  try {
    return await run();
  } catch (err) {
    if (err instanceof ImportError || err instanceof AiRunError) return text(err.message, 422);
    console.error("[fp-hub/assistant] failed", err);
    return text("Something went wrong in the hub. Nothing more was saved.", 500);
  }
}

export async function GET(req: NextRequest) {
  return handle(req, async () => {
    const q = req.nextUrl.searchParams;
    const item = q.get("item");
    if (item) return text(await assistantEvidence(item));
    if (q.get("search")) return text(await searchBrief());
    const work = await assistantWork();
    await recordVisit("evidence");
    return NextResponse.json({ work }, { headers: noStore });
  });
}

export async function POST(req: NextRequest) {
  return handle(req, async () => {
    const body = await req.text();
    if (Buffer.byteLength(body) > MAX_IMPORT_BYTES) return text("The file is larger than 2 MB.", 413);
    return NextResponse.json(await assistantFile(body, req.nextUrl.searchParams.get("save") === "1"), { headers: noStore });
  });
}
