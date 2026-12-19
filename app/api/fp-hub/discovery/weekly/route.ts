import { NextResponse } from "next/server";
import { fpAiConfigured } from "@/lib/fp-hub/ai-extract";
import { cronAuthorised } from "@/lib/fp-hub/cron";
import { startWeeklyRun } from "@/lib/fp-hub/discovery";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Vercel cron, Mondays 06:00 UTC (08:00 Central Africa time): sends this
 * week's deep search to the AI service as a background batch.
 */
export async function GET(req: Request) {
  if (!cronAuthorised(req)) return NextResponse.json({ error: "Not authorised." }, { status: 401 });
  if (!fpAiConfigured()) return NextResponse.json({ skipped: "AI features are switched off (FP_HUB_AI_ENABLED)." });
  try {
    return NextResponse.json(await startWeeklyRun());
  } catch (err) {
    console.error("[fp-hub/discovery] weekly start failed", err);
    return NextResponse.json({ error: "Couldn't start the weekly search." }, { status: 500 });
  }
}
