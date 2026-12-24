/** Hub account maintenance used by reset-password.ts. Works on one open connection to the hub database. */
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import type { Client } from "pg";

export interface HubAccount {
  id: string;
  name: string;
  email: string;
  role: string;
  locked: boolean;
}

/** Accounts that can sign in to the hub. */
export async function hubAccounts(db: Client): Promise<HubAccount[]> {
  const r = await db.query(
    `SELECT u.id, u.name, u.email, m.role::text AS role,
            (COALESCE(u."lockedUntil" > (now() AT TIME ZONE 'UTC'), false) OR COALESCE(a."lockedUntil" > (now() AT TIME ZONE 'UTC'), false)) AS locked
       FROM "User" u
       JOIN "FpMember" m ON m."userId" = u.id AND m.active
       LEFT JOIN "LoginAttempt" a ON a.email = u.email
      WHERE u.active
      ORDER BY (m.role::text = 'ADMIN') DESC, u.email`,
  );
  return r.rows;
}

/** Why a password can't be used, or null. bcrypt ignores everything after 72 bytes. */
export function passwordProblem(p: string): string | null {
  if (p.length < 12) return "Use at least 12 characters.";
  if (Buffer.byteLength(p) > 72) return "Use at most 72 characters.";
  if (p !== p.trim()) return "It starts or ends with a space.";
  if (/^postgres(ql)?:\/\//.test(p)) return "That is the connection string, not a password.";
  return null;
}

/** Sets the password, clears any lock, and records it in the audit log. All or nothing. */
export async function resetPassword(db: Client, account: HubAccount, password: string): Promise<void> {
  const problem = passwordProblem(password);
  if (problem) throw new Error(`${problem} Nothing was changed.`);
  const hash = await bcrypt.hash(password, 12);
  await db.query("BEGIN");
  try {
    const u = await db.query(
      `UPDATE "User" SET "passwordHash" = $1, "passwordChangedAt" = now() AT TIME ZONE 'UTC', "mustChangePassword" = false, "failedLoginCount" = 0, "lockedUntil" = NULL, "updatedAt" = now() AT TIME ZONE 'UTC' WHERE id = $2`,
      [hash, account.id],
    );
    if (u.rowCount !== 1) throw new Error("That account no longer exists. Nothing was changed.");
    await db.query(`UPDATE "LoginAttempt" SET attempts = 0, "lockedUntil" = NULL, "updatedAt" = now() AT TIME ZONE 'UTC' WHERE email = $1`, [account.email]);
    await db.query(
      `INSERT INTO "AuditEvent" (id, "userId", "userEmail", "userName", "userRole", "userAgent", action, "entityType", "entityId", detail) VALUES ($1, $2, $3, $4, $5, 'reset-password command', 'UPDATE', 'User', $2, 'Password reset from the command line; any lock cleared')`,
      [randomUUID(), account.id, account.email, account.name, `FP_${account.role}`],
    );
    await db.query("COMMIT");
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  }
}
