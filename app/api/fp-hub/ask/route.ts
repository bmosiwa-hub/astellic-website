import { NextResponse } from "next/server";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { AiRunError, fpAiConfigured } from "@/lib/fp-hub/ai-extract";
import { runAsk } from "@/lib/fp-hub/ai-research";
import { checkSources, mayUseDoc, renderContext, selectEntries, selectPassages, type AskDoc, type AskEntry } from "@/lib/fp-hub/ask";
import { fpAudit, getFpActor } from "@/lib/fp-hub/auth";
import { deserialize } from "@/lib/fp-hub/extract";
import { aiAssistAllowed, canAccessCountry } from "@/lib/fp-hub/permissions";
import { countryLabel } from "@/lib/fp-hub/queries";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Body: { question, countryId? }. countryId limits the material to that
 * country (plus cross-country documents); without it, all the member's countries.
 */
export async function POST(req: Request) {
  const actor = await getFpActor();
  if (!actor) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  const gate = aiAssistAllowed(actor, fpAiConfigured(), "ask");
  if (!gate.ok) return NextResponse.json({ error: gate.reason }, { status: 403 });

  let body: { question?: string; countryId?: string | null };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const question = String(body.question ?? "").trim().slice(0, 2000);
  if (question.length < 5) return NextResponse.json({ error: "Type a question." }, { status: 400 });
  const countryId = body.countryId ? String(body.countryId) : null;
  if (countryId && !canAccessCountry(actor.scope, countryId)) return NextResponse.json({ error: "Country not found." }, { status: 404 });

  // Note: an empty object inside OR matches nothing in Prisma, so "all countries" is written without OR.
  const where = countryId
    ? { OR: [{ countryId }, { countryId: null }] }
    : actor.scope.allCountries
      ? {}
      : { OR: [{ countryId: { in: actor.scope.countryIds } }, { countryId: null }] };
  const rows = await prisma.fpSourceDocument.findMany({
    where: { deletedAt: null, ...where },
    select: { id: true, ref: true, title: true, publisher: true, publicationYear: true, confidential: true, aiProcessingAllowed: true, extractedText: true, country: { select: { name: true, slotLabel: true } } },
    orderBy: { ref: "asc" },
  });
  const docs: AskDoc[] = rows.map((d) => ({
    id: d.id,
    ref: d.ref,
    title: d.title,
    publisher: d.publisher,
    year: d.publicationYear,
    country: d.country ? countryLabel(d.country) : null,
    confidential: d.confidential,
    aiProcessingAllowed: d.aiProcessingAllowed,
    segments: deserialize(d.extractedText),
  }));
  const usable = docs.filter(mayUseDoc);
  const withheld = docs.filter((d) => !mayUseDoc(d)).map((d) => ({ ref: d.ref, title: d.title }));
  const noText = usable.filter((d) => !d.segments.length).map((d) => ({ ref: d.ref, title: d.title }));

  const entryRows = await prisma.fpEvidenceExtract.findMany({
    where: { documentId: { in: usable.map((d) => d.id) } },
    select: { id: true, ref: true, locator: true, summary: true, quote: true, status: true, document: { select: { ref: true } }, country: { select: { name: true, slotLabel: true } } },
    orderBy: { ref: "asc" },
  });
  const entries: AskEntry[] = entryRows.map((e) => ({
    id: e.id,
    ref: e.ref,
    docRef: e.document.ref,
    locator: e.locator,
    summary: e.summary ?? "",
    quote: e.quote,
    status: e.status,
    country: e.country ? countryLabel(e.country) : null,
  }));

  const passages = selectPassages(question, usable);
  const chosenEntries = selectEntries(question, entries);
  if (!passages.length && !chosenEntries.length) {
    return NextResponse.json({
      paragraphs: [],
      gaps: ["The library has no readable text that may be sent to the AI service for this selection."],
      suggestedSearches: [],
      withheld,
      noText,
      usedDocs: 0,
      usedEntries: 0,
    });
  }

  let run;
  try {
    run = await runAsk(question, renderContext(passages, usable, chosenEntries));
  } catch (err) {
    if (err instanceof AiRunError) return NextResponse.json({ error: err.message }, { status: 502 });
    console.error("[fp-hub/ask] failed", err);
    return NextResponse.json({ error: "The question couldn't be answered. Try again." }, { status: 500 });
  }

  const docIds = new Map(docs.map((d) => [d.ref, d.id]));
  const paragraphs = run.output.paragraphs.map((p) => ({ text: p.text, sources: checkSources(p.sources, passages, chosenEntries, docIds) }));
  const unverified = paragraphs.reduce((n, p) => n + p.sources.filter((s) => !s.verified).length, 0);

  await fpAudit(actor, {
    action: "VIEW",
    entityType: "FpQuestion",
    entityId: countryId ?? "all",
    detail: `Question with ${run.model} (tokens in/out ${run.usage.input}/${run.usage.output}): "${question.slice(0, 300)}". Sent ${new Set(passages.map((p) => p.docRef)).size} documents (${[...new Set(passages.map((p) => p.docRef))].join(", ")}) and ${chosenEntries.length} evidence entries; ${unverified} cited quotes not verified.`,
  });

  return NextResponse.json({
    paragraphs,
    gaps: run.output.gaps,
    suggestedSearches: run.output.suggested_searches.slice(0, 3),
    withheld,
    noText,
    usedDocs: new Set(passages.map((p) => p.docRef)).size,
    usedEntries: chosenEntries.length,
    model: run.model,
  });
}
