import { NextResponse } from "next/server";
import { clientIp, rateLimitOk } from "@/lib/simple-rate-limit";
import { AiError, aiConfigured, askAboutDocument, askHub, getAiDocument, relationships, summarise } from "@/lib/hp-hub/ai";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * HP-Hub AI assistant.
 * POST { mode: "summary" | "relations" | "question", slug, question? }   about one document
 * POST { mode: "hub", question, country? }                              across the hub
 */
export async function POST(req: Request) {
  if (!aiConfigured()) return NextResponse.json({ error: "The AI assistant isn't available right now." }, { status: 503 });

  let body: { mode?: string; slug?: string; question?: string; country?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const mode = body.mode;
  const question = typeof body.question === "string" ? body.question.trim().slice(0, 600) : "";

  // Per-visitor limits (best effort; see lib/simple-rate-limit).
  const ip = clientIp(req);
  if (!rateLimitOk(`hp-ai:${ip}`, 20, 60 * 60 * 1000) || !rateLimitOk(`hp-ai-day:${ip}`, 60, 24 * 60 * 60 * 1000)) {
    return NextResponse.json({ error: "You've reached the limit for AI questions for now. Please try again later." }, { status: 429 });
  }

  try {
    if (mode === "hub") {
      if (question.length < 3) return NextResponse.json({ error: "Type a question first." }, { status: 400 });
      const country = typeof body.country === "string" && /^[a-z0-9-]{1,60}$/.test(body.country) ? body.country : undefined;
      return NextResponse.json(await askHub(question, country));
    }

    if (mode !== "summary" && mode !== "relations" && mode !== "question") {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }
    const slug = typeof body.slug === "string" ? body.slug.slice(0, 200) : "";
    const doc = slug ? await getAiDocument(slug) : null;
    if (!doc) return NextResponse.json({ error: "Document not found." }, { status: 404 });

    if (mode === "summary") return NextResponse.json(await summarise(doc));
    if (mode === "relations") return NextResponse.json(await relationships(doc));
    if (question.length < 3) return NextResponse.json({ error: "Type a question first." }, { status: 400 });
    return NextResponse.json(await askAboutDocument(doc, question));
  } catch (err) {
    const message = err instanceof AiError ? err.message : "The assistant couldn't answer just now. Please try again later.";
    if (!(err instanceof AiError)) console.error("[hp-hub/ai] route failed", err);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
