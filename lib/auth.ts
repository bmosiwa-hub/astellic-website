import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { prisma } from "@/lib/prisma";
import { fpDb } from "@/lib/fp-hub/db";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { authConfig } from "@/auth.config";

// ── Constants ─────────────────────────────────────────────────────────────────

const MAX_ATTEMPTS    = 5;           // lock after this many consecutive failures
const LOCK_MINUTES    = 30;          // how long to lock the account
const LOCK_MS         = LOCK_MINUTES * 60 * 1000;

// ── Schema ────────────────────────────────────────────────────────────────────

const loginSchema = z.object({
  email:    z.string().email(),
  password: z.string().min(1),
});

// ── Helpers ───────────────────────────────────────────────────────────────────

// Each helper takes the database to use: the website's, or the FP Financing
// Hub's own (hub accounts and their sign-in records live only in the hub database).
type Db = typeof prisma;

async function recordLoginEvent(db: Db, opts: {
  email:         string;
  userId?:       string;
  success:       boolean;
  ipAddress:     string;
  userAgent:     string;
  failureReason?: string;
}) {
  try {
    await db.loginEvent.create({
      data: {
        email:         opts.email,
        userId:        opts.userId,
        success:       opts.success,
        ipAddress:     opts.ipAddress,
        userAgent:     opts.userAgent,
        failureReason: opts.failureReason,
      },
    });
  } catch {
    // Never let audit failures block authentication
    console.error("[auth] Failed to write LoginEvent");
  }
}

async function getOrCreateAttemptRecord(db: Db, email: string) {
  return db.loginAttempt.upsert({
    where:  { email },
    update: {},
    create: { email, attempts: 0 },
  });
}

async function incrementFailure(db: Db, email: string, currentAttempts: number) {
  const newCount   = currentAttempts + 1;
  const shouldLock = newCount >= MAX_ATTEMPTS;
  await db.loginAttempt.update({
    where: { email },
    data: {
      attempts:      newCount,
      lastAttemptAt: new Date(),
      lockedUntil:   shouldLock ? new Date(Date.now() + LOCK_MS) : undefined,
    },
  });
  return { locked: shouldLock, attemptsLeft: Math.max(0, MAX_ATTEMPTS - newCount) };
}

async function resetAttempts(db: Db, email: string, userId: string) {
  await Promise.all([
    db.loginAttempt.update({
      where: { email },
      data:  { attempts: 0, lockedUntil: null, lastAttemptAt: new Date() },
    }).catch(() => {}),
    db.user.update({
      where: { id: userId },
      data:  {
        failedLoginCount: 0,
        lastLoginAt:      new Date(),
        lockedUntil:      null,
      },
    }).catch(() => {}),
  ]);
}

// ── Exported lockout-check helper (used by login page to surface details) ─────

export async function checkLoginLockout(email: string): Promise<{
  locked:       boolean;
  lockedUntil?: Date;
  attemptsLeft: number;
}> {
  const rec = await prisma.loginAttempt.findUnique({ where: { email } });
  if (!rec) return { locked: false, attemptsLeft: MAX_ATTEMPTS };

  if (rec.lockedUntil && rec.lockedUntil > new Date()) {
    return { locked: true, lockedUntil: rec.lockedUntil, attemptsLeft: 0 };
  }

  // Lock has expired — reset silently
  if (rec.lockedUntil && rec.lockedUntil <= new Date()) {
    await prisma.loginAttempt.update({
      where: { email },
      data:  { attempts: 0, lockedUntil: null },
    }).catch(() => {});
    return { locked: false, attemptsLeft: MAX_ATTEMPTS };
  }

  return {
    locked:       false,
    attemptsLeft: Math.max(0, MAX_ATTEMPTS - rec.attempts),
  };
}

// ── NextAuth config ───────────────────────────────────────────────────────────

export const { handlers, signIn, signOut, auth } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: {
        email:     { label: "Email",     type: "email"    },
        password:  { label: "Password",  type: "password" },
        ipAddress: { label: "IP",        type: "text"     },
        userAgent: { label: "UserAgent", type: "text"     },
        // Which system the login form belongs to: "astelfin" (default) or "hphub".
        // "fphub" = FP Financing Hub. Access to each is granted separately
        // (User.astelfinAccess / HpMember / FpMember).
        portal:    { label: "Portal",    type: "text"     },
      },
      async authorize(credentials) {
        const parsed = loginSchema.safeParse(credentials);
        if (!parsed.success) return null;

        const { email, password } = parsed.data;
        const ipAddress = (credentials?.ipAddress as string) || "unknown";
        const userAgent = (credentials?.userAgent as string) || "unknown";

        // Which system the form belongs to. FP Hub accounts live in the hub's
        // own database (FP_HUB_DATABASE_URL), so a hub sign-in reads and writes
        // only there, and the website's sign-in never touches hub tables.
        const portal = credentials?.portal === "hphub" ? "hphub" : credentials?.portal === "fphub" ? "fphub" : "astelfin";
        const db: Db = portal === "fphub" ? fpDb : prisma;

        // ── 1. Lockout check ────────────────────────────────────────────────
        const attemptRec = await getOrCreateAttemptRecord(db, email);
        if (attemptRec.lockedUntil && attemptRec.lockedUntil > new Date()) {
          await recordLoginEvent(db, {
            email, success: false, ipAddress, userAgent,
            failureReason: "ACCOUNT_LOCKED",
          });
          return null;
        }

        // ── 2. Find user ─────────────────────────────────────────────────────
        const base = {
          id: true, name: true, email: true, passwordHash: true, role: true,
          active: true, lockedUntil: true, mustChangePassword: true,
          totpEnabled: true, astelfinAccess: true,
        } as const;
        const user =
          portal === "fphub"
            ? await fpDb.user.findUnique({ where: { email }, select: { ...base, fpMember: { select: { role: true, active: true } } } })
            : await prisma.user.findUnique({ where: { email }, select: { ...base, hpMember: { select: { role: true, active: true } } } });

        if (!user) {
          await incrementFailure(db, email, attemptRec.attempts);
          await recordLoginEvent(db, {
            email, success: false, ipAddress, userAgent,
            failureReason: "USER_NOT_FOUND",
          });
          return null;
        }

        if (!user.active) {
          await recordLoginEvent(db, {
            email, userId: user.id, success: false, ipAddress, userAgent,
            failureReason: "ACCOUNT_INACTIVE",
          });
          return null;
        }

        // Also check User-level lock (in case admin locked via the settings page)
        if (user.lockedUntil && user.lockedUntil > new Date()) {
          await recordLoginEvent(db, {
            email, userId: user.id, success: false, ipAddress, userAgent,
            failureReason: "ACCOUNT_LOCKED",
          });
          return null;
        }

        // ── 2b. System access ────────────────────────────────────────────────
        const hpRole    = "hpMember" in user && user.hpMember?.active ? user.hpMember.role : null;
        const fpRole    = "fpMember" in user && user.fpMember?.active ? user.fpMember.role : null;
        const hasAccess = portal === "hphub" ? !!hpRole : portal === "fphub" ? !!fpRole : user.astelfinAccess;

        // ── 3. Password check ────────────────────────────────────────────────
        const valid = await bcrypt.compare(password, user.passwordHash);

        if (!valid) {
          const { locked, attemptsLeft } = await incrementFailure(db, email, attemptRec.attempts);
          await recordLoginEvent(db, {
            email, userId: user.id, success: false, ipAddress, userAgent,
            failureReason: locked
              ? `ACCOUNT_LOCKED_AFTER_${MAX_ATTEMPTS}_ATTEMPTS`
              : `INVALID_PASSWORD (${attemptsLeft} attempts left)`,
          });
          return null;
        }

        // Checked after the password, so the response can't be used to probe
        // which accounts exist or which systems they can use.
        if (!hasAccess) {
          await recordLoginEvent(db, {
            email, userId: user.id, success: false, ipAddress, userAgent,
            failureReason: portal === "hphub" ? "NO_HPHUB_ACCESS" : portal === "fphub" ? "NO_FPHUB_ACCESS" : "NO_ASTELFIN_ACCESS",
          });
          return null;
        }

        // ── 4. Success — reset counters ──────────────────────────────────────
        await resetAttempts(db, email, user.id);
        await recordLoginEvent(db, {
          email, userId: user.id, success: true, ipAddress, userAgent,
        });

        // A hub session carries no website rights, whatever the hub account's
        // own fields say: no Astelfin access (middleware refuses it), no HP-Hub
        // role, and a site role that no website check recognises.
        if (portal === "fphub") {
          return {
            id:                 user.id,
            name:               user.name,
            email:              user.email,
            role:               "FP_HUB",
            mustChangePassword: user.mustChangePassword,
            totpEnabled:        false,
            astelfinAccess:     false,
            hpRole:             null,
            fpRole,
          };
        }

        return {
          id:                 user.id,
          name:               user.name,
          email:              user.email,
          role:               user.role,
          mustChangePassword: user.mustChangePassword,
          totpEnabled:        user.totpEnabled,
          astelfinAccess:     user.astelfinAccess,
          hpRole,
          fpRole:             null,
        };
      },
    }),
  ],
  session: {
    strategy: "jwt",
    // Inactivity timeout enforced server-side: the cookie/JWT expires ~31 minutes
    // after the last request, so a session cannot survive the machine being
    // closed — reopening after an idle gap lands on the login page. The client
    // InactivityGuard signs out at exactly 30 minutes of no activity (online);
    // the extra minute here keeps the server from expiring a still-active session
    // a moment before the client's own logout. `updateAge: 0` rolls the expiry on
    // every request, so navigation + the client keep-alive ping keep an
    // actively-used session valid.
    maxAge:    31 * 60,
    updateAge: 0,
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id                = user.id;
        token.role              = (user as { role: string }).role;
        token.mustChangePassword = (user as { mustChangePassword?: boolean }).mustChangePassword ?? false;
        token.totpEnabled       = (user as { totpEnabled?: boolean }).totpEnabled ?? false;
        token.astelfinAccess    = (user as { astelfinAccess?: boolean }).astelfinAccess ?? true;
        token.hpRole            = (user as { hpRole?: string | null }).hpRole ?? null;
        token.fpRole            = (user as { fpRole?: string | null }).fpRole ?? null;
      }
      return token;
    },
    async session({ session, token }) {
      if (token) {
        session.user.id                = token.id   as string;
        session.user.role              = token.role as string;
        session.user.mustChangePassword = token.mustChangePassword as boolean | undefined;
        session.user.totpEnabled        = token.totpEnabled as boolean | undefined;
        // Tokens issued before this field existed count as having Astelfin access.
        session.user.astelfinAccess     = token.astelfinAccess !== false;
        session.user.hpRole             = (token.hpRole as string | null | undefined) ?? null;
        session.user.fpRole             = (token.fpRole as string | null | undefined) ?? null;
      }
      return session;
    },
  },
});
