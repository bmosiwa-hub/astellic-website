/**
 * FP Financing Hub — server-side authorisation. The single choke point:
 * every page and server action calls requireFpPage / requireFp. Middleware is
 * only a coarse first filter.
 *
 * Role, active flag and country list are read from the database on every
 * call, so revoking access takes effect immediately.
 */
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { auditEvent } from "@/lib/audit";
import { FP_BASE_PATH } from "./constants";
import { can, canAccessCountry, type FpAccessScope, type FpCapability, type FpRoleName } from "./permissions";

export interface FpActor {
  memberId: string;
  userId: string;
  name: string;
  email: string;
  role: FpRoleName;
  aiUseAllowed: boolean;
  scope: FpAccessScope;
}

export class FpAuthError extends Error {
  constructor(message = "You don't have permission to do that.") {
    super(message);
    this.name = "FpAuthError";
  }
}

export async function getFpActor(): Promise<FpActor | null> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;
  const m = await prisma.fpMember.findUnique({
    where: { userId },
    select: {
      id: true,
      role: true,
      active: true,
      allCountries: true,
      aiUseAllowed: true,
      countryAccess: { select: { countryId: true } },
      user: { select: { name: true, email: true, active: true } },
    },
  });
  if (!m || !m.active || !m.user.active) return null;
  return {
    memberId: m.id,
    userId,
    name: m.user.name,
    email: m.user.email,
    role: m.role,
    aiUseAllowed: m.aiUseAllowed,
    scope: { role: m.role, allCountries: m.allCountries, countryIds: m.countryAccess.map((a) => a.countryId) },
  };
}

/** For pages: redirects when not allowed. Pass countryId to check workspace access. */
export async function requireFpPage(capability?: FpCapability, countryId?: string | null): Promise<FpActor> {
  const actor = await getFpActor();
  if (!actor) redirect(`${FP_BASE_PATH}/login?error=no_access`);
  if (capability && !can(actor.role, capability)) redirect(`${FP_BASE_PATH}?err=${encodeURIComponent("You don't have permission to open that page.")}`);
  if (countryId !== undefined && !canAccessCountry(actor.scope, countryId))
    redirect(`${FP_BASE_PATH}?err=${encodeURIComponent("You don't have access to that country workspace.")}`);
  return actor;
}

/** For server actions and route handlers: throws when not allowed. */
export async function requireFp(capability?: FpCapability, countryId?: string | null): Promise<FpActor> {
  const actor = await getFpActor();
  if (!actor) throw new FpAuthError("Your session has ended. Please sign in again.");
  if (capability && !can(actor.role, capability)) throw new FpAuthError();
  if (countryId !== undefined && !canAccessCountry(actor.scope, countryId)) throw new FpAuthError("You don't have access to that country workspace.");
  return actor;
}

/** Writes to the tamper-evident audit trail in the hub database. Never blocks the action. */
export async function fpAudit(actor: FpActor, event: Parameters<typeof auditEvent>[1]): Promise<void> {
  try {
    const h = await headers();
    await auditEvent(
      {
        userId: actor.userId,
        userEmail: actor.email,
        userName: actor.name,
        userRole: `FP_${actor.role}`,
        ipAddress: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? "unknown",
        userAgent: h.get("user-agent") ?? "unknown",
      },
      event,
      prisma,
    );
  } catch (err) {
    console.error("[fp-hub/audit] failed to write audit event", err);
  }
}
