import { fpDb as prisma } from "@/lib/fp-hub/db";

export async function memberOptions() {
  const m = await prisma.fpMember.findMany({ where: { user: { active: true } }, select: { id: true, user: { select: { name: true } } }, orderBy: { user: { name: "asc" } } });
  return m.map((x) => ({ id: x.id, name: x.user.name }));
}

export function recValues(r: Record<string, unknown>): Partial<Record<string, string | null>> {
  const out: Partial<Record<string, string | null>> = {};
  for (const [k, v] of Object.entries(r)) if (v == null || typeof v === "string") out[k] = v as string | null;
  return out;
}
