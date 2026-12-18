"use server";

/** FP Financing Hub administration: country workspaces, financial years, members, own account. */
import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { fpAudit, requireFp } from "./auth";
import { FP_BASE_PATH, WORKSPACE_SECTIONS } from "./constants";
import { isFpRole } from "./permissions";

const enc = encodeURIComponent;
const str = (f: FormData, k: string, max: number) => String(f.get(k) ?? "").trim().slice(0, max);
function go(path: string, q: string): never {
  redirect(`${FP_BASE_PATH}${path}${q ? `?${q}` : ""}`);
}

// ── Country workspaces ───────────────────────────────────────────────────────

export async function saveCountry(formData: FormData): Promise<void> {
  const actor = await requireFp("country.manage");
  const id = str(formData, "id", 60);
  const name = str(formData, "name", 100) || null;
  const isoCode = str(formData, "isoCode", 3).toUpperCase() || null;
  const localCurrency = str(formData, "localCurrency", 3).toUpperCase() || null;
  const fyRaw = str(formData, "fiscalYearStartMonth", 2);
  const fiscalYearStartMonth = fyRaw ? Number(fyRaw) : null;
  const confirmed = formData.get("confirmed") === "on";
  const isPilot = formData.get("isPilot") === "on";
  const archived = formData.get("archived") === "on";
  const notes = str(formData, "notes", 2000) || null;
  const back = (q: string) => go("/admin/countries", q);

  if (isoCode && !/^[A-Z]{3}$/.test(isoCode)) back(`err=${enc("ISO code must be 3 letters (ISO 3166-1 alpha-3), e.g. MWI.")}`);
  if (localCurrency && !/^[A-Z]{3}$/.test(localCurrency)) back(`err=${enc("Currency must be a 3-letter ISO 4217 code, e.g. MWK.")}`);
  if (fiscalYearStartMonth !== null && !(Number.isInteger(fiscalYearStartMonth) && fiscalYearStartMonth >= 1 && fiscalYearStartMonth <= 12))
    back(`err=${enc("Fiscal-year start month must be 1–12.")}`);
  if (confirmed && (!name || !isoCode)) back(`err=${enc("A confirmed country needs a name and ISO code.")}`);

  const before = await prisma.fpCountry.findUnique({ where: { id } });
  if (!before) back(`err=${enc("Workspace not found.")}`);
  try {
    const after = await prisma.fpCountry.update({
      where: { id },
      data: { name, isoCode, localCurrency, fiscalYearStartMonth, confirmed, isPilot, archived, notes },
    });
    await fpAudit(actor, { action: "UPDATE", entityType: "FpCountry", entityId: id, previousValue: before, newValue: after });
  } catch {
    back(`err=${enc("That ISO code is already used by another workspace.")}`);
  }
  revalidatePath(FP_BASE_PATH, "layout");
  back(`ok=${enc("Workspace saved.")}#c-${id}`);
}

export async function addCountry(): Promise<void> {
  const actor = await requireFp("country.manage");
  const count = await prisma.fpCountry.count();
  let n = count + 1;
  while (await prisma.fpCountry.findUnique({ where: { slotLabel: `Country ${n}` } })) n++;
  const c = await prisma.fpCountry.create({
    data: {
      slotLabel: `Country ${n}`,
      sortOrder: n,
      notes: "Country not yet confirmed by the client.",
      sections: { create: WORKSPACE_SECTIONS.map((s) => ({ sectionKey: s.key })) },
    },
  });
  await fpAudit(actor, { action: "CREATE", entityType: "FpCountry", entityId: c.id, newValue: c });
  revalidatePath(FP_BASE_PATH, "layout");
  go("/admin/countries", `ok=${enc(`${c.slotLabel} created.`)}#c-${c.id}`);
}

export async function addFinancialYear(formData: FormData): Promise<void> {
  const actor = await requireFp("country.manage");
  const countryId = str(formData, "countryId", 60);
  const label = str(formData, "label", 30);
  const start = str(formData, "startDate", 10);
  const end = str(formData, "endDate", 10);
  const back = (q: string) => go("/admin/countries", q);
  if (!label || !/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) back(`err=${enc("A financial year needs a label, a start date and an end date.")}`);
  const startDate = new Date(`${start}T00:00:00Z`);
  const endDate = new Date(`${end}T00:00:00Z`);
  if (!(endDate > startDate)) back(`err=${enc("The end date must be after the start date.")}`);
  try {
    const fy = await prisma.fpFinancialYear.create({ data: { countryId, label, startDate, endDate } });
    await fpAudit(actor, { action: "CREATE", entityType: "FpFinancialYear", entityId: fy.id, newValue: fy });
  } catch {
    back(`err=${enc(`Financial year "${label}" already exists for this country.`)}`);
  }
  back(`ok=${enc(`Financial year ${label} added.`)}#c-${countryId}`);
}

export async function deleteFinancialYear(formData: FormData): Promise<void> {
  const actor = await requireFp("country.manage");
  const id = str(formData, "id", 60);
  const fy = await prisma.fpFinancialYear.findUnique({
    where: { id },
    include: { _count: { select: { financing: true, requirements: true, commodity: true } } },
  });
  if (!fy) go("/admin/countries", "");
  if (fy._count.financing + fy._count.requirements + fy._count.commodity > 0)
    go("/admin/countries", `err=${enc(`${fy.label} has financing records and can't be deleted.`)}`);
  await prisma.fpFinancialYear.delete({ where: { id } });
  await fpAudit(actor, { action: "DELETE", entityType: "FpFinancialYear", entityId: id, previousValue: fy });
  go("/admin/countries", `ok=${enc(`Financial year ${fy.label} removed.`)}#c-${fy.countryId}`);
}

// ── Members ──────────────────────────────────────────────────────────────────

async function assertAdminRemains(memberId: string, nextRole: string, nextActive: boolean) {
  const m = await prisma.fpMember.findUnique({ where: { id: memberId } });
  if (m?.role === "ADMIN" && m.active && (nextRole !== "ADMIN" || !nextActive)) {
    const others = await prisma.fpMember.count({ where: { role: "ADMIN", active: true, id: { not: memberId } } });
    if (!others) go("/admin/members", `err=${enc("Keep at least one active Administrator.")}`);
  }
}

async function setCountryAccess(memberId: string, countryIds: string[]) {
  const valid = await prisma.fpCountry.findMany({ where: { id: { in: countryIds } }, select: { id: true } });
  await prisma.$transaction([
    prisma.fpCountryAccess.deleteMany({ where: { memberId } }),
    prisma.fpCountryAccess.createMany({ data: valid.map((c) => ({ memberId, countryId: c.id })) }),
  ]);
}

export async function grantMember(formData: FormData): Promise<void> {
  const actor = await requireFp("members.manage");
  const email = str(formData, "email", 254).toLowerCase();
  const role = str(formData, "role", 20);
  if (!isFpRole(role)) go("/admin/members", `err=${enc("Choose a role.")}`);
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) go("/admin/members", `err=${enc("No account with that email. Create a hub-only account below.")}`);
  const allCountries = formData.get("allCountries") === "on";
  const m = await prisma.fpMember.upsert({
    where: { userId: user.id },
    update: { role, active: true, allCountries },
    create: { userId: user.id, role, allCountries, grantedById: actor.memberId },
  });
  await fpAudit(actor, { action: "UPDATE", entityType: "FpMember", entityId: m.id, newValue: { email, role, allCountries }, detail: "FP Hub access granted" });
  go("/admin/members", `ok=${enc(`${email} now has access. Assign countries below if not all.`)}#m-${m.id}`);
}

export async function updateMember(formData: FormData): Promise<void> {
  const actor = await requireFp("members.manage");
  const id = str(formData, "id", 60);
  const role = str(formData, "role", 20);
  const active = formData.get("active") === "on";
  const allCountries = formData.get("allCountries") === "on";
  const aiUseAllowed = formData.get("aiUseAllowed") === "on";
  const countryIds = formData.getAll("countryIds").map(String);
  const before = await prisma.fpMember.findUnique({ where: { id }, include: { countryAccess: true } });
  if (!before) go("/admin/members", "");
  if (!isFpRole(role)) go("/admin/members", `err=${enc("Choose a role.")}`);
  if (id === actor.memberId && (role !== "ADMIN" || !active)) go("/admin/members", `err=${enc("You can't remove your own Administrator access.")}`);
  await assertAdminRemains(id, role, active);
  await prisma.fpMember.update({ where: { id }, data: { role, active, allCountries, aiUseAllowed } });
  await setCountryAccess(id, allCountries ? [] : countryIds);
  await fpAudit(actor, {
    action: "UPDATE",
    entityType: "FpMember",
    entityId: id,
    previousValue: { role: before.role, active: before.active, allCountries: before.allCountries, aiUseAllowed: before.aiUseAllowed, countries: before.countryAccess.map((a) => a.countryId) },
    newValue: { role, active, allCountries, aiUseAllowed, countries: allCountries ? "ALL" : countryIds },
  });
  go("/admin/members", `ok=${enc("Member updated.")}#m-${id}`);
}

export interface CreateAccountState {
  error?: string;
  created?: { email: string; tempPassword: string };
}

/** Creates an account that can use only the FP Hub. The temporary password is shown once. */
export async function createHubAccount(_prev: CreateAccountState, formData: FormData): Promise<CreateAccountState> {
  let actor;
  try {
    actor = await requireFp("members.manage");
  } catch (e) {
    return { error: (e as Error).message };
  }
  const name = str(formData, "name", 200);
  const email = str(formData, "email", 254).toLowerCase();
  const role = str(formData, "role", 20);
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a name and a valid email." };
  if (!isFpRole(role)) return { error: "Choose a role." };
  if (await prisma.user.findUnique({ where: { email } })) return { error: "An account with that email exists; grant it access instead." };
  const temp = randomBytes(12).toString("base64url");
  const user = await prisma.user.create({
    data: {
      name,
      email,
      passwordHash: await bcrypt.hash(temp, 12),
      role: "STAFF",
      astelfinAccess: false,
      mustChangePassword: true,
      permissions: {},
      fpMember: { create: { role, grantedById: actor.memberId } },
    },
  });
  await fpAudit(actor, { action: "CREATE", entityType: "User", entityId: user.id, newValue: { name, email, role, astelfinAccess: false }, detail: "FP-Hub-only account created" });
  revalidatePath(`${FP_BASE_PATH}/admin/members`);
  return { created: { email, tempPassword: temp } };
}

// ── Own account ──────────────────────────────────────────────────────────────

export async function changePassword(formData: FormData): Promise<void> {
  const actor = await requireFp();
  const current = String(formData.get("current") ?? "");
  const next = String(formData.get("next") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  const user = await prisma.user.findUniqueOrThrow({ where: { id: actor.userId } });
  const fail = (msg: string) => go("/account", `err=${enc(msg)}${user.mustChangePassword ? "&force=1" : ""}`);
  if (next.length < 12) fail("Use at least 12 characters.");
  if (next !== confirm) fail("The new passwords don't match.");
  if (!(await bcrypt.compare(current, user.passwordHash))) fail("Your current password is incorrect.");
  if (await bcrypt.compare(next, user.passwordHash)) fail("Choose a different password.");
  await prisma.user.update({
    where: { id: actor.userId },
    data: { passwordHash: await bcrypt.hash(next, 12), mustChangePassword: false, passwordChangedAt: new Date() },
  });
  await fpAudit(actor, { action: "UPDATE", entityType: "User", entityId: actor.userId, detail: "Password changed via FP Hub" });
  go("/account", `ok=${enc("Password changed.")}`);
}
