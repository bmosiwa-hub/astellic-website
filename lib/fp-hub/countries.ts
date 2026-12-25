/** Creating country workspaces (server-only), shared by the admin page and Claude's connection. */
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { fpAudit, type FpActor } from "./auth";
import { WORKSPACE_SECTIONS } from "./constants";
import { ImportError, validCountry } from "./import-format";

/** Adds an empty workspace, "Country N". */
export async function newWorkspace(actor: FpActor, name: string | null = null, isoCode: string | null = null) {
  let n = (await prisma.fpCountry.count()) + 1;
  while (await prisma.fpCountry.findUnique({ where: { slotLabel: `Country ${n}` } })) n++;
  const c = await prisma.fpCountry.create({
    data: {
      slotLabel: `Country ${n}`,
      sortOrder: n,
      name,
      isoCode,
      notes: "Country not yet confirmed by the client.",
      sections: { create: WORKSPACE_SECTIONS.map((s) => ({ sectionKey: s.key })) },
    },
  });
  await fpAudit(actor, { action: "CREATE", entityType: "FpCountry", entityId: c.id, newValue: c });
  return c;
}

/**
 * Makes sure a country is listed: an existing one is left as it is; otherwise the
 * first unnamed, unused workspace takes the name, or a new one is added. It stays
 * unconfirmed, and currency and fiscal year stay blank, until an administrator sets them.
 */
export async function ensureCountry(actor: FpActor, rawName: string, rawIso: string, save: boolean): Promise<{ name: string; created: boolean }> {
  const name = rawName.trim();
  const isoCode = rawIso.trim().toUpperCase();
  if (!validCountry(name, isoCode)) throw new ImportError('Give the country\'s name and its 3-letter ISO code, for example "Zambia" ZMB.');
  const existing = await prisma.fpCountry.findFirst({ where: { OR: [{ name: { equals: name, mode: "insensitive" } }, { isoCode }] } });
  if (existing?.archived) throw new ImportError(`${existing.name ?? name} is archived in the hub. An administrator can restore it under Country workspaces.`);
  if (existing?.name) return { name: existing.name, created: false };
  if (!save) return { name, created: true };
  const free = existing ?? (await prisma.fpCountry.findFirst({ where: { name: null, isoCode: null, archived: false, confirmed: false, documents: { none: {} }, financing: { none: {} } }, orderBy: { sortOrder: "asc" } }));
  if (free) {
    const after = await prisma.fpCountry.update({ where: { id: free.id }, data: { name, isoCode } });
    await fpAudit(actor, { action: "UPDATE", entityType: "FpCountry", entityId: free.id, previousValue: free, newValue: after });
  } else await newWorkspace(actor, name, isoCode);
  return { name, created: true };
}
