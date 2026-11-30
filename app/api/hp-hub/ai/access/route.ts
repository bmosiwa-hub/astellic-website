import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { clientIp, rateLimitOk } from "@/lib/simple-rate-limit";
import { clearSession, currentAiUser, normaliseEmail, quotaFor, sendVerificationCode, verifyCode } from "@/lib/hp-hub/ai-access";

export const dynamic = "force-dynamic";

/** GET: the visitor's AI allowance. */
export async function GET() {
  return NextResponse.json(await quotaFor(await currentAiUser()));
}

/**
 * POST { action: "send", email }          email a verification code
 * POST { action: "verify", email, code }  check it and start a session
 * POST { action: "signout" }              forget this browser's address
 */
export async function POST(req: Request) {
  let body: { action?: string; email?: string; code?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const ip = clientIp(req);

  if (body.action === "signout") {
    await clearSession();
    return NextResponse.json(await quotaFor(null));
  }

  const email = normaliseEmail(body.email);
  if (!email) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });

  if (body.action === "send") {
    if (!rateLimitOk(`hp-ai-code:${ip}`, 10, 60 * 60 * 1000)) {
      return NextResponse.json({ error: "Too many codes requested. Please try again later." }, { status: 429 });
    }
    const res = await sendVerificationCode(email);
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: 429 });
    return NextResponse.json({ sent: true, ...(res.devCode ? { devCode: res.devCode } : {}) });
  }

  if (body.action === "verify") {
    if (!rateLimitOk(`hp-ai-verify:${ip}`, 20, 60 * 60 * 1000)) {
      return NextResponse.json({ error: "Too many attempts. Please try again later." }, { status: 429 });
    }
    const res = await verifyCode(email, body.code ?? "");
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });
    // The cookie set above is only readable from the next request, so look the user up directly.
    return NextResponse.json(await quotaFor(await prisma.hpAiUser.findUnique({ where: { email } })));
  }

  return NextResponse.json({ error: "Invalid request" }, { status: 400 });
}

