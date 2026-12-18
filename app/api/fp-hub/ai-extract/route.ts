import { NextResponse } from "next/server";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { batchLabel, checkItems, norm, planBatches } from "@/lib/fp-hub/ai-check";
import { AiRunError, fpAiConfigured, runAiExtraction } from "@/lib/fp-hub/ai-extract";
import { fpAudit, getFpActor } from "@/lib/fp-hub/auth";
import { deserialize } from "@/lib/fp-hub/extract";
import { aiAllowed, canAccessCountry } from "@/lib/fp-hub/permissions";
import { withRef } from "@/lib/fp-hub/refs";

export const dynamic = "force-dynamic";
// One batch is one AI request; allow it time to finish.
export const maxDuration = 300;

/**
 * Runs AI extraction on one batch of a document's text. The browser calls it
 * once per batch so progress is visible and each request stays short.
 * Body: { documentId, batch } (batch is a 0-based index from planBatches).
 */
export async function POST(req: Request) {
  const actor = await getFpActor();
  if (!actor) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  let body: { documentId?: string; batch?: number };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const doc = await prisma.fpSourceDocument.findUnique({
    where: { id: String(body.documentId ?? "") },
    include: { country: { select: { name: true, slotLabel: true } } },
  });
  if (!doc || doc.deletedAt || !canAccessCountry(actor.scope, doc.countryId)) return NextResponse.json({ error: "Document not found." }, { status: 404 });

  // Every gate is checked on each request, so withdrawing an authorisation stops a run mid-way.
  const gate = aiAllowed(actor, doc, fpAiConfigured());
  if (!gate.ok) return NextResponse.json({ error: gate.reason }, { status: 403 });

  const batches = planBatches(deserialize(doc.extractedText));
  const i = Number(body.batch);
  if (!Number.isInteger(i) || i < 0 || i >= batches.length) return NextResponse.json({ error: "No such part of the document." }, { status: 400 });
  const batch = batches[i];

  let run;
  try {
    run = await runAiExtraction(batch, {
      title: doc.title,
      publisher: doc.publisher,
      reportingPeriod: doc.reportingPeriod,
      country: doc.country ? (doc.country.name ?? doc.country.slotLabel) : null,
    });
  } catch (err) {
    if (err instanceof AiRunError) return NextResponse.json({ error: err.message }, { status: 502 });
    console.error("[fp-hub/ai] extraction failed", err);
    return NextResponse.json({ error: "AI extraction failed. Try this batch again." }, { status: 500 });
  }

  const checked = checkItems(run.items, batch);

  // Skip anything already recorded from the same place with the same quote (e.g. a batch run twice).
  const existing = await prisma.fpEvidenceExtract.findMany({ where: { documentId: doc.id }, select: { locator: true, quote: true } });
  const have = new Set(existing.map((e) => `${e.locator}|${norm(e.quote ?? "")}`));
  const fresh = checked.kept.filter((k) => !have.has(`${k.locator}|${norm(k.quote)}`));

  const created: string[] = [];
  for (const k of fresh) {
    const ex = await withRef(
      "EV",
      async () => (await prisma.fpEvidenceExtract.findFirst({ where: { ref: { startsWith: "EV-" } }, orderBy: { ref: "desc" }, select: { ref: true } }))?.ref ?? null,
      (ref) =>
        prisma.$transaction(async (tx) => {
          const row = await tx.fpEvidenceExtract.create({
            data: {
              ref,
              countryId: doc.countryId,
              documentId: doc.id,
              locatorType: k.locatorType as never,
              locator: k.locator,
              quote: k.quote,
              kind: k.kind as never,
              statementType: k.statementType as never,
              thematicCategory: k.thematicCategory,
              summary: k.summary,
              originalValue: k.value,
              origin: "AI_EXTRACTED",
              aiModel: run.model,
              confidence: k.confidence,
              notes: k.notes.length ? `Automatic checks: ${k.notes.join(" ")}` : null,
              createdById: actor.memberId,
            },
          });
          await tx.fpValidationEvent.create({
            data: {
              entityType: "FpEvidenceExtract",
              entityId: row.id,
              action: "CREATE",
              toStatus: "PENDING_REVIEW",
              after: k.value,
              reason: `Suggested by AI (${run.model}); run by ${actor.name}`,
              actorId: actor.memberId,
            },
          });
          return row;
        }),
    );
    created.push(ex.ref);
  }

  const label = batchLabel(batch);
  await fpAudit(actor, {
    action: "CREATE",
    entityType: "FpEvidenceExtract",
    entityId: doc.id,
    detail: `AI extraction on ${doc.ref} (${label}) with ${run.model}: ${run.items.length} suggested, ${created.length} saved for review, ${checked.dropped.length} discarded by checks, ${checked.kept.length - fresh.length} already recorded. Tokens in/out: ${run.usage.input}/${run.usage.output}.`,
  });

  return NextResponse.json({
    batch: i,
    label,
    suggested: run.items.length,
    saved: created,
    duplicates: checked.kept.length - fresh.length,
    dropped: checked.dropped,
  });
}
