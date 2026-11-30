/**
 * Who may use the HP-Hub AI assistant, and how much.
 *
 *  - A visitor verifies an email address with a 6-digit code sent to it.
 *    Verification sets a signed, httpOnly session cookie (no password) that
 *    lasts 24 hours, so visitors verify once a day.
 *  - Each verified address may ask AI_MONTHLY_LIMIT questions per calendar
 *    month (UTC). Summaries, comparisons and questions each count as one.
 *  - Only the address, verification time and a count of questions (mode and
 *    document, never the question text) are stored.
 */
import { createHmac, randomInt, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { escapeHtml, sendMail } from "@/lib/mail";

export const AI_MONTHLY_LIMIT = 5;
const CODE_TTL_MS = 15 * 60 * 1000;
const MAX_CODE_ATTEMPTS = 5;
const MAX_CODES_PER_EMAIL = 3; // per CODE_TTL window
const SESSION_COOKIE = "hp_ai_session";
// Visitors verify their email once a day.
const SESSION_HOURS = 24;

function secret(): string {
  return process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || "hp-hub-dev-secret";
}

function hmac(value: string): string {
  return createHmac("sha256", secret()).update(value).digest("base64url");
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Lower-cased address if it looks like a real, deliverable email; otherwise null. */
export function normaliseEmail(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const email = input.trim().toLowerCase();
  if (email.length > 254) return null;
  const m = email.match(/^([a-z0-9.!#$%&'*+/=?^_`{|}~-]+)@([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+)$/);
  if (!m || m[1].length > 64 || m[1].startsWith(".") || m[1].endsWith(".") || m[1].includes("..")) return null;
  if (!/\.[a-z]{2,}$/.test(m[2])) return null;
  return email;
}

// ── Month window ─────────────────────────────────────────────────────────────

export function monthStart(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

export function nextMonthStart(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

// ── Session cookie ───────────────────────────────────────────────────────────

export function signSession(email: string, now = Date.now()): string {
  const exp = now + SESSION_HOURS * 60 * 60 * 1000;
  const payload = `${Buffer.from(email).toString("base64url")}.${exp}`;
  return `${payload}.${hmac(`session:${payload}`)}`;
}

export function readSession(token: string | undefined, now = Date.now()): string | null {
  if (!token) return null;
  const [b64, exp, sig] = token.split(".");
  if (!b64 || !exp || !sig) return null;
  if (!same(sig, hmac(`session:${b64}.${exp}`))) return null;
  if (!(Number(exp) > now)) return null;
  return normaliseEmail(Buffer.from(b64, "base64url").toString("utf8"));
}

async function setSessionCookie(email: string) {
  (await cookies()).set(SESSION_COOKIE, signSession(email), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_HOURS * 60 * 60,
  });
}

export async function clearSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** The verified visitor behind this request, if any. */
export async function currentAiUser() {
  const email = readSession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!email) return null;
  const user = await prisma.hpAiUser.findUnique({ where: { email } });
  return user?.verifiedAt ? user : null;
}

// ── Allowance ────────────────────────────────────────────────────────────────

export interface AiQuota {
  verified: boolean;
  email?: string;
  used: number;
  limit: number;
  remaining: number;
  resetsOn: string; // ISO date of the next reset
  /** Testing accounts listed in HP_HUB_AI_UNLIMITED_EMAILS have no monthly limit. */
  unlimited?: boolean;
}

/** Addresses exempt from the monthly limit (comma-separated in HP_HUB_AI_UNLIMITED_EMAILS), e.g. for testing. */
export function isUnlimited(email: string): boolean {
  return (process.env.HP_HUB_AI_UNLIMITED_EMAILS ?? "")
    .split(",")
    .map((e) => normaliseEmail(e))
    .includes(email.toLowerCase());
}

export async function quotaFor(user: { id: string; email: string } | null): Promise<AiQuota> {
  const resetsOn = nextMonthStart().toISOString().slice(0, 10);
  if (!user) return { verified: false, used: 0, limit: AI_MONTHLY_LIMIT, remaining: 0, resetsOn };
  const used = await prisma.hpAiQuestion.count({ where: { userId: user.id, createdAt: { gte: monthStart() } } });
  if (isUnlimited(user.email)) return { verified: true, email: user.email, used, limit: AI_MONTHLY_LIMIT, remaining: AI_MONTHLY_LIMIT, resetsOn, unlimited: true };
  return { verified: true, email: user.email, used, limit: AI_MONTHLY_LIMIT, remaining: Math.max(0, AI_MONTHLY_LIMIT - used), resetsOn };
}

/**
 * Takes one question from this month's allowance. The row is written first and
 * then counted, so two requests at once can't both use the last question.
 */
export async function reserveQuestion(user: { id: string; email: string }, mode: string, documentId?: string): Promise<{ ok: true; id: string } | { ok: false }> {
  const userId = user.id;
  const row = await prisma.hpAiQuestion.create({ data: { userId, mode, documentId: documentId ?? null } });
  if (isUnlimited(user.email)) return { ok: true, id: row.id };
  const earlier = await prisma.hpAiQuestion.count({
    where: { userId, createdAt: { gte: monthStart() }, OR: [{ createdAt: { lt: row.createdAt } }, { createdAt: row.createdAt, id: { lt: row.id } }] },
  });
  if (earlier >= AI_MONTHLY_LIMIT) {
    await prisma.hpAiQuestion.delete({ where: { id: row.id } });
    return { ok: false };
  }
  return { ok: true, id: row.id };
}

/** Gives a question back when no answer was produced. */
export async function releaseQuestion(id: string) {
  await prisma.hpAiQuestion.delete({ where: { id } }).catch(() => {});
}

// ── Verification codes ───────────────────────────────────────────────────────

function codeHash(email: string, code: string) {
  return hmac(`code:${email}:${code}`);
}

export type SendCodeResult = { ok: true; devCode?: string } | { ok: false; error: string };

export async function sendVerificationCode(email: string): Promise<SendCodeResult> {
  const since = new Date(Date.now() - CODE_TTL_MS);
  const recent = await prisma.hpAiCode.count({ where: { email, createdAt: { gte: since } } });
  if (recent >= MAX_CODES_PER_EMAIL) return { ok: false, error: "Too many codes were sent to this address. Please wait 15 minutes and try again." };

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const record = await prisma.hpAiCode.create({ data: { email, codeHash: codeHash(email, code), expiresAt: new Date(Date.now() + CODE_TTL_MS) } });

  const sent = await sendMail({
    to: email,
    fromName: "Astellic HP-Hub",
    subject: `Your HP-Hub verification code: ${code}`,
    html: `<div style="font-family:Arial,sans-serif;color:#0b2545;max-width:480px">
      <p>Use this code to verify your email address and ask questions with the HP-Hub AI assistant:</p>
      <p style="font-size:28px;font-weight:bold;letter-spacing:6px;margin:16px 0">${code}</p>
      <p>The code expires in 15 minutes. If you didn't request it, you can ignore this email.</p>
      <p style="color:#6b7280;font-size:12px">Sent to ${escapeHtml(email)} by Astellic's Health Policy Intelligence Hub (HP-Hub).</p>
    </div>`,
  });

  if (!sent) {
    // Local development without an email service: show the code instead.
    if (process.env.NODE_ENV !== "production") {
      console.info(`[hp-hub/ai-access] DEV verification code for ${email}: ${code}`);
      return { ok: true, devCode: code };
    }
    await prisma.hpAiCode.delete({ where: { id: record.id } }).catch(() => {});
    return { ok: false, error: "We couldn't send the code to that address. Check it and try again." };
  }
  return { ok: true };
}

export async function verifyCode(email: string, code: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const clean = String(code ?? "").replace(/\D/g, "");
  const record = await prisma.hpAiCode.findFirst({
    where: { email, usedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  if (!record) return { ok: false, error: "That code has expired. Request a new one." };
  if (record.attempts >= MAX_CODE_ATTEMPTS) return { ok: false, error: "Too many wrong attempts. Request a new code." };
  await prisma.hpAiCode.update({ where: { id: record.id }, data: { attempts: { increment: 1 } } });
  if (clean.length !== 6 || !same(record.codeHash, codeHash(email, clean))) return { ok: false, error: "That code isn't right. Check the email and try again." };

  await prisma.$transaction([
    prisma.hpAiCode.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
    prisma.hpAiUser.upsert({ where: { email }, create: { email, verifiedAt: new Date() }, update: { verifiedAt: new Date() } }),
  ]);
  await setSessionCookie(email);
  return { ok: true };
}
