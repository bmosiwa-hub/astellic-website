"use server";

/** Administrator decisions on evidence summaries (FpInsight): publish, edit, reject, withdraw. */
import { revalidatePath } from "next/cache";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { fpAudit, requireFp, type FpActor } from "./auth";
import { FP_BASE_PATH, FP_PUBLIC_PATH } from "./constants";
import { VETTED_WHERE } from "./insight-engine";
import { insightDocRefs, unsupportedNumbers } from "./insights";

export type InsightResult = { ok: true; published?: number } | { ok: false; error: string };

function refresh() {
  revalidatePath(FP_BASE_PATH, "layout");
  revalidatePath(FP_PUBLIC_PATH, "layout");
}

async function publishOne(actor: FpActor, id: string): Promise<string | null> {
  const i = await prisma.fpInsight.findUnique({ where: { id } });
  if (!i) return "That summary no longer exists: a newer analysis replaced it.";
  if (i.status === "PUBLISHED") return null;
  if (i.status === "SUPERSEDED") return "A newer summary has replaced this one.";
  const refs = insightDocRefs(i);
  const usable = await prisma.fpSourceDocument.count({ where: { ref: { in: refs }, ...VETTED_WHERE } });
  if (usable !== refs.length) return "One of its sources is no longer vetted evidence. Run the analysis again.";
  const now = new Date();
  await prisma.$transaction([
    prisma.fpInsight.update({ where: { id }, data: { status: "PUBLISHED", decidedById: actor.memberId, decidedAt: now, publishedAt: now } }),
    ...(i.replacesRef ? [prisma.fpInsight.updateMany({ where: { ref: i.replacesRef, status: "PUBLISHED" }, data: { status: "SUPERSEDED" } })] : []),
  ]);
  await fpAudit(actor, { action: "UPDATE", entityType: "FpInsight", entityId: id, detail: `Published ${i.ref}: ${i.headline}${i.warnings.length ? ` (with ${i.warnings.length} warning(s) shown)` : ""}${i.replacesRef ? `, replacing ${i.replacesRef}` : ""}` });
  return null;
}

async function admin(countryId: string | null): Promise<FpActor | { error: string }> {
  try {
    return await requireFp("evidence.vet", countryId);
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function publishInsight(id: string): Promise<InsightResult> {
  const i = await prisma.fpInsight.findUnique({ where: { id: String(id) }, select: { countryId: true } });
  const actor = await admin(i?.countryId ?? null);
  if ("error" in actor) return { ok: false, error: actor.error };
  const error = await publishOne(actor, String(id));
  refresh();
  return error ? { ok: false, error } : { ok: true };
}

/** Publishes the listed drafts that have no warnings. */
export async function publishClean(ids: string[]): Promise<InsightResult> {
  const rows = await prisma.fpInsight.findMany({ where: { id: { in: ids.map(String).slice(0, 200) }, status: "DRAFT", warnings: { isEmpty: true } }, select: { id: true, countryId: true } });
  let published = 0;
  for (const r of rows) {
    const actor = await admin(r.countryId);
    if ("error" in actor) return { ok: false, error: actor.error };
    if (!(await publishOne(actor, r.id))) published++;
  }
  refresh();
  return { ok: true, published };
}

export async function setInsightStatus(id: string, to: "REJECTED" | "DRAFT"): Promise<InsightResult> {
  if (to !== "REJECTED" && to !== "DRAFT") return { ok: false, error: "Unknown decision." };
  const i = await prisma.fpInsight.findUnique({ where: { id: String(id) } });
  if (!i) return { ok: false, error: "That summary no longer exists." };
  const actor = await admin(i.countryId);
  if ("error" in actor) return { ok: false, error: actor.error };
  if (i.status === "SUPERSEDED") return { ok: false, error: "A newer summary has replaced this one." };
  await prisma.fpInsight.update({ where: { id: i.id }, data: { status: to, decidedById: actor.memberId, decidedAt: new Date(), publishedAt: null } });
  await fpAudit(actor, { action: "UPDATE", entityType: "FpInsight", entityId: i.id, detail: `${to === "REJECTED" ? "Rejected" : "Withdrew to draft"} ${i.ref}: ${i.headline}` });
  refresh();
  return { ok: true };
}

export async function editInsight(id: string, input: { headline: string; body: string; implication: string }): Promise<InsightResult> {
  const i = await prisma.fpInsight.findUnique({ where: { id: String(id) } });
  if (!i) return { ok: false, error: "That summary no longer exists." };
  const actor = await admin(i.countryId);
  if ("error" in actor) return { ok: false, error: actor.error };
  const headline = String(input.headline ?? "").trim().slice(0, 300);
  const body = String(input.body ?? "").trim().slice(0, 4000);
  const implication = String(input.implication ?? "").trim().slice(0, 1500) || null;
  if (!headline || !body) return { ok: false, error: "The headline and explanation can't be empty." };
  const quotes = [...(i.sources as { quote: string }[]), ...((i.chart as { points: { quote: string }[] } | null)?.points ?? [])].map((s) => s.quote);
  const missing = unsupportedNumbers(`${headline} ${body} ${implication ?? ""}`, quotes);
  const warnings = [...i.warnings.filter((w) => !w.startsWith("Number")), ...(missing.length ? [`Number${missing.length === 1 ? "" : "s"} not in the cited quotes: ${missing.join(", ")}. Check before publishing.`] : [])];
  await prisma.fpInsight.update({ where: { id: i.id }, data: { headline, body, implication, edited: true, warnings } });
  await fpAudit(actor, { action: "UPDATE", entityType: "FpInsight", entityId: i.id, previousValue: { headline: i.headline, body: i.body, implication: i.implication }, newValue: { headline, body, implication } });
  refresh();
  return { ok: true };
}
