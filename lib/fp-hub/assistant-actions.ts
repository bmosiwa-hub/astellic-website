"use server";

/** Places an administrator wants Claude to write an insight for. */
import { revalidatePath } from "next/cache";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { fpAudit, requireFp } from "./auth";
import { FP_BASE_PATH } from "./constants";
import { canAccessCountry } from "./permissions";
import { canSeeSnapshot } from "./snapshot-access";
import { resolvePlace } from "./snapshot-engine";

export type PlaceResult = { ok: true; area: string } | { ok: false; error: string };

export async function requestInsight(level: string, area: string, countries: string[]): Promise<PlaceResult> {
  try {
    const actor = await requireFp("evidence.vet", null);
    const p = await resolvePlace(String(level), String(area ?? ""), (Array.isArray(countries) ? countries : []).map(String), (id) => canAccessCountry(actor.scope, id));
    if (p.level !== "GLOBAL" && !p.countries.length) return { ok: false, error: "Choose at least one country to include." };
    const data = { countries: p.countries, requestedById: actor.memberId, requestedAt: new Date() };
    await prisma.fpInsightPlace.upsert({ where: { level_area: { level: p.level as never, area: p.area } }, create: { level: p.level as never, area: p.area, ...data }, update: data });
    await fpAudit(actor, { action: "CREATE", entityType: "FpInsightPlace", detail: `Asked Claude for an insight on ${p.area}` });
    revalidatePath(`${FP_BASE_PATH}/insights`);
    return { ok: true, area: p.area };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Stops keeping a requested place up to date. Its insights stay. */
export async function stopFollowing(level: string, area: string): Promise<PlaceResult> {
  try {
    const actor = await requireFp("evidence.vet", null);
    const where = { level_area: { level: String(level) as never, area: String(area) } };
    const p = await prisma.fpInsightPlace.findUnique({ where });
    if (!p) return { ok: false, error: "That place isn't on the list any more." };
    if (!(await canSeeSnapshot(actor, p))) return { ok: false, error: "You don't have access to that place." };
    await prisma.fpInsightPlace.update({ where, data: { requestedAt: null, requestedById: null } });
    await fpAudit(actor, { action: "UPDATE", entityType: "FpInsightPlace", detail: `Stopped keeping ${area} up to date` });
    revalidatePath(`${FP_BASE_PATH}/insights`);
    return { ok: true, area: String(area) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
