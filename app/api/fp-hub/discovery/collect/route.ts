import { NextResponse } from "next/server";
import { fpAiConfigured } from "@/lib/fp-hub/ai-extract";
import { cronAuthorised } from "@/lib/fp-hub/cron";
import { collectWeeklyRuns } from "@/lib/fp-hub/discovery";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Vercel cron (daily): adds finished weekly searches to the review list. Opening the review page does the same. */
export async function GET(req: Request) {
  if (!cronAuthorised(req)) return NextResponse.json({ error: "Not authorised." }, { status: 401 });
  if (!fpAiConfigured()) return NextResponse.json({ skipped: "AI features are switched off (FP_HUB_AI_ENABLED)." });
  try {
    return NextResponse.json(await collectWeeklyRuns());
  } catch (err) {
    console.error("[fp-hub/discovery] collect failed", err);
    return NextResponse.json({ error: "Couldn't collect the weekly search." }, { status: 500 });
  }
}
