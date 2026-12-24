import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { getFpActor } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH } from "@/lib/fp-hub/constants";
import { ImportError, MAX_IMPORT_BYTES } from "@/lib/fp-hub/import-format";
import { loadFile } from "@/lib/fp-hub/load-files";
import { can } from "@/lib/fp-hub/permissions";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Body: { text, save }. Checks a prepared file and, with save, adds its sources for vetting or its insights as drafts. */
export async function POST(req: Request) {
  const actor = await getFpActor();
  if (!actor) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  if (!can(actor.role, "evidence.vet")) return NextResponse.json({ error: "Only administrators can load files." }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { text?: unknown; save?: unknown };
  if (typeof body.text !== "string" || !body.text.trim()) return NextResponse.json({ error: "The file is empty." }, { status: 400 });
  if (Buffer.byteLength(body.text) > MAX_IMPORT_BYTES) return NextResponse.json({ error: "The file is larger than 2 MB." }, { status: 413 });
  try {
    const r = await loadFile(actor, body.text, body.save === true);
    if (r.saved) revalidatePath(FP_BASE_PATH, "layout");
    return NextResponse.json(r);
  } catch (err) {
    if (err instanceof ImportError) return NextResponse.json({ error: err.message }, { status: 422 });
    console.error("[fp-hub/load] failed", err);
    return NextResponse.json({ error: "The file couldn't be loaded. Try again." }, { status: 500 });
  }
}
