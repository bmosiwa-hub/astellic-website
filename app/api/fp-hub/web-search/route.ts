import { NextResponse } from "next/server";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { AiRunError, fpAiConfigured } from "@/lib/fp-hub/ai-extract";
import { runWebSearch } from "@/lib/fp-hub/ai-research";
import { fpAudit, getFpActor } from "@/lib/fp-hub/auth";
import { aiAssistAllowed, canAccessCountry } from "@/lib/fp-hub/permissions";
import { countryLabel } from "@/lib/fp-hub/queries";

export const dynamic = "force-dynamic";
// A search runs several web searches in one AI request.
export const maxDuration = 300;

/** Body: { request, countryId? }. Returns sources found online; adds nothing to the library. */
export async function POST(req: Request) {
  const actor = await getFpActor();
  if (!actor) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  const gate = aiAssistAllowed(actor, fpAiConfigured(), "search");
  if (!gate.ok) return NextResponse.json({ error: gate.reason }, { status: 403 });

  let body: { request?: string; countryId?: string | null };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const request = String(body.request ?? "").trim().slice(0, 1500);
  if (request.length < 5) return NextResponse.json({ error: "Describe what to search for." }, { status: 400 });
  const countryId = body.countryId ? String(body.countryId) : null;
  let countryName: string | null = null;
  if (countryId) {
    if (!canAccessCountry(actor.scope, countryId)) return NextResponse.json({ error: "Country not found." }, { status: 404 });
    const c = await prisma.fpCountry.findUnique({ where: { id: countryId }, select: { name: true, slotLabel: true } });
    if (!c) return NextResponse.json({ error: "Country not found." }, { status: 404 });
    // An unconfirmed slot ("Country 2") means nothing to a web search.
    countryName = c.name ?? null;
    if (!countryName) return NextResponse.json({ error: `${countryLabel(c)} has no confirmed country name yet. Choose "Any country" and name the country in the request.` }, { status: 400 });
  }

  let result;
  try {
    result = await runWebSearch(request, countryName);
  } catch (err) {
    if (err instanceof AiRunError) return NextResponse.json({ error: err.message }, { status: 502 });
    console.error("[fp-hub/web-search] failed", err);
    return NextResponse.json({ error: "The online search failed. Try again." }, { status: 500 });
  }

  // Mark sources already in the library.
  const urls = result.sources.map((s) => s.url);
  const existing = await prisma.fpSourceDocument.findMany({ where: { sourceUrl: { in: urls }, deletedAt: null }, select: { id: true, ref: true, sourceUrl: true } });
  const inLibrary = Object.fromEntries(existing.map((d) => [d.sourceUrl!, { id: d.id, ref: d.ref }]));

  await fpAudit(actor, {
    action: "VIEW",
    entityType: "FpWebSearch",
    entityId: countryId ?? "all",
    detail: `Online search with ${result.model} (${result.usage.searches} web searches, tokens in/out ${result.usage.input}/${result.usage.output}): "${request.slice(0, 300)}". ${result.sources.length} sources reported${result.removed.length ? `, ${result.removed.length} removed (links not in search results)` : ""}.`,
  });

  return NextResponse.json({ ...result, inLibrary, country: countryName });
}
