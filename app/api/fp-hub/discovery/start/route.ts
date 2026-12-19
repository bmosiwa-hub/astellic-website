import { NextResponse } from "next/server";
import { fpAiConfigured } from "@/lib/fp-hub/ai-extract";
import { fpAudit, getFpActor } from "@/lib/fp-hub/auth";
import { startManualRun } from "@/lib/fp-hub/discovery";
import { aiAssistAllowed } from "@/lib/fp-hub/permissions";

export const dynamic = "force-dynamic";

/** Starts a deep search from the portal. The browser then runs its searches one by one. */
export async function POST() {
  const actor = await getFpActor();
  if (!actor) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  const gate = aiAssistAllowed(actor, fpAiConfigured(), "search");
  if (!gate.ok) return NextResponse.json({ error: gate.reason }, { status: 403 });
  const run = await startManualRun(actor.memberId);
  await fpAudit(actor, { action: "CREATE", entityType: "FpDiscoveryRun", entityId: run.id, detail: "Deep search started from the portal" });
  return NextResponse.json({ id: run.id, tasks: run.tasks });
}
