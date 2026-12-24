import { NextResponse } from "next/server";
import { AiRunError, fpAiConfigured } from "@/lib/fp-hub/ai-extract";
import { fpAudit, getFpActor } from "@/lib/fp-hub/auth";
import { analyseNow } from "@/lib/fp-hub/insight-engine";
import { aiAssistAllowed, can, canAccessCountry } from "@/lib/fp-hub/permissions";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Body: { countryId: string | null }. Analyses the vetted evidence for a country (null = global) into draft insights. */
export async function POST(req: Request) {
  const actor = await getFpActor();
  if (!actor) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  if (!can(actor.role, "evidence.vet")) return NextResponse.json({ error: "Only administrators can run the analysis." }, { status: 403 });
  const gate = aiAssistAllowed(actor, fpAiConfigured(), "ask");
  if (!gate.ok) return NextResponse.json({ error: gate.reason }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { countryId?: string | null };
  const countryId = body.countryId ? String(body.countryId) : null;
  if (!canAccessCountry(actor.scope, countryId)) return NextResponse.json({ error: "Country not found." }, { status: 404 });
  try {
    const r = await analyseNow(countryId, actor.memberId);
    await fpAudit(actor, { action: "CREATE", entityType: "FpInsightRun", entityId: countryId ?? "global", detail: `Analysed ${r.docs} vetted documents with ${r.model}: ${r.added} draft insights, ${r.dropped} discarded` });
    return NextResponse.json(r);
  } catch (err) {
    if (err instanceof AiRunError) return NextResponse.json({ error: err.message }, { status: 422 });
    console.error("[fp-hub/insights] failed", err);
    return NextResponse.json({ error: "The analysis couldn't be completed. Try again." }, { status: 500 });
  }
}
