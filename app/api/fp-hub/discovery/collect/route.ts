import { NextResponse } from "next/server";
import { fpAiConfigured } from "@/lib/fp-hub/ai-extract";
import { cronAuthorised } from "@/lib/fp-hub/cron";
import { collectWeeklyRuns } from "@/lib/fp-hub/discovery";
import { collectAnalyses, submitWaitingAnalyses } from "@/lib/fp-hub/insight-engine";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Vercel cron (daily): adds finished weekly searches to the vetting list, saves
 * finished analyses as draft insights, and sends newly vetted evidence for
 * analysis. Opening the portal pages also collects whatever has finished.
 */
export async function GET(req: Request) {
  if (!cronAuthorised(req)) return NextResponse.json({ error: "Not authorised." }, { status: 401 });
  if (!fpAiConfigured()) return NextResponse.json({ skipped: "AI features are switched off (FP_HUB_AI_ENABLED)." });
  try {
    const searches = await collectWeeklyRuns();
    const analyses = await collectAnalyses();
    const { submitted } = await submitWaitingAnalyses();
    return NextResponse.json({ searches: searches.collected, analyses: analyses.collected, submitted });
  } catch (err) {
    console.error("[fp-hub/discovery] collect failed", err);
    return NextResponse.json({ error: "Couldn't collect the background work." }, { status: 500 });
  }
}
