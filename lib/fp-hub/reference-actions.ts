"use server";

/** Funding sources and financing agents (reference data). Administrators only; audited. */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { fpAudit, requireFp } from "./auth";
import { FP_BASE_PATH } from "./constants";
import { SOURCE_TYPES } from "./financing";

const enc = encodeURIComponent;
const str = (f: FormData, k: string, max: number) => String(f.get(k) ?? "").trim().slice(0, max);
function back(q: string): never {
  revalidatePath(FP_BASE_PATH, "layout");
  redirect(`${FP_BASE_PATH}/admin/reference?${q}`);
}

export async function saveSource(f: FormData): Promise<void> {
  const actor = await requireFp("reference.manage");
  const id = str(f, "id", 60);
  const name = str(f, "name", 200);
  const sourceType = str(f, "sourceType", 40);
  if (!name) back(`err=${enc("Give the source a name.")}`);
  if (!(sourceType in SOURCE_TYPES)) back(`err=${enc("Choose the source type.")}`);
  // Only government money counts as domestic public financing.
  const data = { name, sourceType: sourceType as never, isDomestic: sourceType === "GOVERNMENT_DOMESTIC", notes: str(f, "notes", 1000) || null };
  try {
    if (id) {
      const before = await prisma.fpFinancingSource.findUnique({ where: { id } });
      if (!before) back(`err=${enc("Source not found.")}`);
      await prisma.fpFinancingSource.update({ where: { id }, data });
      await fpAudit(actor, { action: "UPDATE", entityType: "FpFinancingSource", entityId: id, previousValue: before, newValue: data });
    } else {
      const s = await prisma.fpFinancingSource.create({ data });
      await fpAudit(actor, { action: "CREATE", entityType: "FpFinancingSource", entityId: s.id, newValue: data });
    }
  } catch {
    back(`err=${enc(`A source called “${name}” already exists.`)}`);
  }
  back(`ok=${enc(`${name} saved.`)}`);
}

export async function saveAgent(f: FormData): Promise<void> {
  const actor = await requireFp("reference.manage");
  const id = str(f, "id", 60);
  const name = str(f, "name", 200);
  const agentType = str(f, "agentType", 60).toUpperCase().replace(/[^A-Z_]/g, "_");
  if (!name || !agentType) back(`err=${enc("An agent needs a name and a type.")}`);
  const data = { name, agentType, notes: str(f, "notes", 1000) || null };
  try {
    if (id) {
      const before = await prisma.fpFinancingAgent.findUnique({ where: { id } });
      if (!before) back(`err=${enc("Agent not found.")}`);
      await prisma.fpFinancingAgent.update({ where: { id }, data });
      await fpAudit(actor, { action: "UPDATE", entityType: "FpFinancingAgent", entityId: id, previousValue: before, newValue: data });
    } else {
      const a = await prisma.fpFinancingAgent.create({ data });
      await fpAudit(actor, { action: "CREATE", entityType: "FpFinancingAgent", entityId: a.id, newValue: data });
    }
  } catch {
    back(`err=${enc(`An agent called “${name}” already exists.`)}`);
  }
  back(`ok=${enc(`${name} saved.`)}`);
}

export async function deleteReference(f: FormData): Promise<void> {
  const actor = await requireFp("reference.manage");
  const id = str(f, "id", 60);
  const type = str(f, "type", 10);
  if (type === "source") {
    const s = await prisma.fpFinancingSource.findUnique({ where: { id }, include: { _count: { select: { records: true, commodity: true } } } });
    if (!s) back("");
    if (s._count.records + s._count.commodity > 0) back(`err=${enc(`${s.name} is used by financing records and can't be deleted.`)}`);
    await prisma.fpFinancingSource.delete({ where: { id } });
    await fpAudit(actor, { action: "DELETE", entityType: "FpFinancingSource", entityId: id, previousValue: s });
    back(`ok=${enc(`${s.name} deleted.`)}`);
  }
  const a = await prisma.fpFinancingAgent.findUnique({ where: { id }, include: { _count: { select: { records: true } } } });
  if (!a) back("");
  if (a._count.records > 0) back(`err=${enc(`${a.name} is used by financing records and can't be deleted.`)}`);
  await prisma.fpFinancingAgent.delete({ where: { id } });
  await fpAudit(actor, { action: "DELETE", entityType: "FpFinancingAgent", entityId: id, previousValue: a });
  back(`ok=${enc(`${a.name} deleted.`)}`);
}
