import { NextResponse } from "next/server";
import { fpAiConfigured } from "@/lib/fp-hub/ai-extract";
import { getFpActor } from "@/lib/fp-hub/auth";
import { runManualTask } from "@/lib/fp-hub/discovery";
import { aiAssistAllowed } from "@/lib/fp-hub/permissions";

export const dynamic = "force-dynamic";
// One deep search (up to 12 web searches) per request.
export const maxDuration = 300;

/** Body: { runId, key }. Runs one search of a deep-search run. */
export async function POST(req: Request) {
  const actor = await getFpActor();
  if (!actor) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  const gate = aiAssistAllowed(actor, fpAiConfigured(), "search");
  if (!gate.ok) return NextResponse.json({ error: gate.reason }, { status: 403 });
  let body: { runId?: string; key?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  try {
    const task = await runManualTask(String(body.runId ?? ""), String(body.key ?? ""));
    return NextResponse.json(task);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
}
