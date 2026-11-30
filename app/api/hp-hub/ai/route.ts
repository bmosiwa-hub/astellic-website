import { NextResponse } from "next/server";
import { clientIp, rateLimitOk } from "@/lib/simple-rate-limit";
import { AiError, aiConfigured, askAboutDocument, askHub, getAiDocument, relationships, summarise, type AiAnswer, type AiTurn } from "@/lib/hp-hub/ai";
import { currentAiUser, quotaFor, releaseQuestion, reserveQuestion } from "@/lib/hp-hub/ai-access";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * HP-Hub AI assistant. Needs a verified email (see ./access); each answer uses
 * one question from the address's monthly allowance.
 *
 * POST { mode: "summary" | "relations" | "question", slug, question? }   about one document
 * POST { mode: "hub", question, country? }                              across the hub
 */
export async function POST(req: Request) {
  if (!aiConfigured()) return NextResponse.json({ error: "The AI assistant isn't available right now." }, { status: 503 });

  let body: { mode?: string; slug?: string; question?: string; country?: string; history?: unknown; context?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const mode = body.mode;
  if (mode !== "summary" && mode !== "relations" && mode !== "question" && mode !== "hub") {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const question = typeof body.question === "string" ? body.question.trim().slice(0, 600) : "";
  if ((mode === "question" || mode === "hub") && question.length < 3) return NextResponse.json({ error: "Type a question first." }, { status: 400 });

  // Earlier turns of this conversation (for follow-up questions), kept small.
  const history: AiTurn[] = (Array.isArray(body.history) ? body.history : [])
    .filter((t): t is AiTurn => !!t && typeof t.q === "string" && typeof t.a === "string")
    .slice(-6)
    .map((t) => ({ q: t.q.slice(0, 600), a: t.a.slice(0, 6000) }));
  const contextSlugs = (Array.isArray(body.context) ? body.context : [])
    .filter((s): s is string => typeof s === "string" && /^[a-z0-9-]{1,200}$/.test(s))
    .slice(0, 12);

  const user = await currentAiUser();
  if (!user) {
    return NextResponse.json({ error: "Verify your email address to ask questions.", needsVerification: true, quota: await quotaFor(null) }, { status: 401 });
  }

  // Backstop against scripted use from one address (the monthly allowance is the real limit).
  if (!rateLimitOk(`hp-ai:${clientIp(req)}`, 30, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many requests. Please try again later." }, { status: 429 });
  }

  // Resolve the document before using up a question.
  let doc: Awaited<ReturnType<typeof getAiDocument>> = null;
  if (mode !== "hub") {
    const slug = typeof body.slug === "string" ? body.slug.slice(0, 200) : "";
    doc = slug ? await getAiDocument(slug) : null;
    if (!doc) return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }

  const reserved = await reserveQuestion(user, mode, doc?.id);
  if (!reserved.ok) {
    const quota = await quotaFor(user);
    return NextResponse.json({ error: "You've used all your questions for this month.", quotaExhausted: true, quota }, { status: 403 });
  }

  try {
    let result: AiAnswer;
    if (mode === "hub") {
      const country = typeof body.country === "string" && /^[a-z0-9-]{1,60}$/.test(body.country) ? body.country : undefined;
      result = await askHub(question, country, history, contextSlugs);
    } else if (mode === "summary") result = await summarise(doc!);
    else if (mode === "relations") result = await relationships(doc!);
    else result = await askAboutDocument(doc!, question, history);
    return NextResponse.json({ ...result, quota: await quotaFor(user) });
  } catch (err) {
    // No answer, so the question doesn't count.
    await releaseQuestion(reserved.id);
    const message = err instanceof AiError ? err.message : "The assistant couldn't answer just now. Please try again later.";
    if (!(err instanceof AiError)) console.error("[hp-hub/ai] route failed", err);
    return NextResponse.json({ error: message, quota: await quotaFor(user) }, { status: 502 });
  }
}
