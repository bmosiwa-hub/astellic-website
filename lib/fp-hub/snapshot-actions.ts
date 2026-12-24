"use server";

/** Administrator decisions on snapshots (the hub's "Insights"): publish, edit, reject, withdraw. */
import type { FpSnapshot } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { fpAudit, requireFp, type FpActor } from "./auth";
import { FP_BASE_PATH, FP_PUBLIC_PATH } from "./constants";
import { VETTED_WHERE } from "./insight-engine";
import { numberWarnings, snapshotDocRefs, type SnapshotContent } from "./snapshot";
import { canSeeSnapshot } from "./snapshot-access";

export type SnapshotResult = { ok: true } | { ok: false; error: string };

async function open(id: string): Promise<{ actor: FpActor; s: FpSnapshot } | { error: string }> {
  try {
    const actor = await requireFp("evidence.vet", null);
    const s = await prisma.fpSnapshot.findUnique({ where: { id: String(id) } });
    if (!s || !(await canSeeSnapshot(actor, s))) return { error: "That insight no longer exists: a newer one replaced it." };
    if (s.status === "SUPERSEDED") return { error: "A newer insight has replaced this one." };
    return { actor, s };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

function refresh() {
  revalidatePath(FP_BASE_PATH, "layout");
  revalidatePath(FP_PUBLIC_PATH, "layout");
}

export async function publishSnapshot(id: string): Promise<SnapshotResult> {
  const r = await open(id);
  if ("error" in r) return { ok: false, error: r.error };
  const { actor, s } = r;
  const usable = await prisma.fpSourceDocument.count({ where: { ref: { in: s.docRefs }, ...VETTED_WHERE } });
  if (usable !== s.docRefs.length) return { ok: false, error: "One of its sources is no longer vetted evidence. Prepare it again from fresh evidence." };
  const now = new Date();
  await prisma.$transaction([
    prisma.fpSnapshot.updateMany({ where: { level: s.level, area: s.area, status: "PUBLISHED", id: { not: s.id } }, data: { status: "SUPERSEDED" } }),
    prisma.fpSnapshot.update({ where: { id: s.id }, data: { status: "PUBLISHED", decidedById: actor.memberId, decidedAt: now, publishedAt: now } }),
  ]);
  await fpAudit(actor, { action: "UPDATE", entityType: "FpSnapshot", entityId: s.id, detail: `Published ${s.ref}, ${s.area}: ${s.title}${s.warnings.length ? ` (with ${s.warnings.length} warning(s) shown)` : ""}` });
  refresh();
  return { ok: true };
}

/** Rejects a draft, or takes a published snapshot off the public hub. */
export async function rejectSnapshot(id: string): Promise<SnapshotResult> {
  const r = await open(id);
  if ("error" in r) return { ok: false, error: r.error };
  const { actor, s } = r;
  await prisma.fpSnapshot.update({ where: { id: s.id }, data: { status: "REJECTED", decidedById: actor.memberId, decidedAt: new Date(), publishedAt: null } });
  await fpAudit(actor, { action: "UPDATE", entityType: "FpSnapshot", entityId: s.id, detail: `${s.status === "PUBLISHED" ? "Removed from the public hub" : "Rejected"} ${s.ref}, ${s.area}: ${s.title}` });
  refresh();
  return { ok: true };
}

/** Wording by position in the current snapshot. A part left out is removed. Values and quotes can't be edited. */
export interface SnapshotEdit {
  title: string;
  bottomLine: string;
  figures: { i: number; label: string; period: string }[];
  sections: { i: number; headline: string; text: string }[];
  comparison: { title: string; note: string } | null;
  considerations: { i: number; text: string }[];
  gaps: string[];
}

export async function editSnapshot(id: string, seenAt: string, e: SnapshotEdit): Promise<SnapshotResult> {
  const r = await open(id);
  if ("error" in r) return { ok: false, error: r.error };
  const { actor, s } = r;
  const old = s.content as unknown as SnapshotContent;
  const t = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
  const pick = <T, E extends { i: number }>(from: T[], edits: E[], f: (part: T, e: E) => T) => edits.filter((x) => from[x.i]).map((x) => f(from[x.i], x));
  const title = t(e.title, 300);
  const content: SnapshotContent = {
    bottomLine: t(e.bottomLine, 1500),
    figures: pick(old.figures, e.figures, (f, x) => ({ ...f, label: t(x.label, 160), period: t(x.period, 60) })),
    sections: pick(old.sections, e.sections, (p, x) => ({ ...p, headline: t(x.headline, 300), text: t(x.text, 3000) })),
    comparison: old.comparison && e.comparison ? { ...old.comparison, title: t(e.comparison.title, 200), note: t(e.comparison.note, 600) } : null,
    considerations: pick(old.considerations, e.considerations, (c, x) => ({ ...c, text: t(x.text, 800) })),
    gaps: e.gaps.map((g) => t(g, 500)).filter(Boolean).slice(0, 8),
  };
  if (!title || !content.bottomLine) return { ok: false, error: "The title and main message can't be empty." };
  if (!content.sections.length) return { ok: false, error: "Keep at least one section." };
  if (content.figures.some((f) => !f.label) || content.sections.some((p) => !p.headline || !p.text) || content.considerations.some((c) => !c.text)) return { ok: false, error: "Fill in every part, or remove it." };
  const warnings = [...s.warnings.filter((w) => !w.startsWith("Number")), ...numberWarnings(title, content)];
  const done = await prisma.fpSnapshot.updateMany({ where: { id: s.id, updatedAt: new Date(seenAt) }, data: { title, content: content as never, docRefs: snapshotDocRefs(content), warnings, edited: true } });
  if (!done.count) return { ok: false, error: "Someone else changed this insight meanwhile. Reload the page and try again." };
  await fpAudit(actor, { action: "UPDATE", entityType: "FpSnapshot", entityId: s.id, detail: `Edited ${s.ref}`, previousValue: { title: s.title, content: old } as never, newValue: { title, content } as never });
  refresh();
  return { ok: true };
}
