import { NextRequest, NextResponse } from "next/server";
import { AiRunError } from "@/lib/fp-hub/ai-extract";
import { fpAudit, getFpActor } from "@/lib/fp-hub/auth";
import { ImportError } from "@/lib/fp-hub/import-format";
import { evidencePack } from "@/lib/fp-hub/insight-engine";
import { can, canAccessCountry } from "@/lib/fp-hub/permissions";
import { resolvePlace, snapshotPack } from "@/lib/fp-hub/snapshot-engine";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Vetted, non-confidential evidence as a text file, to analyse outside the hub.
 * ?country=<id|global> for evidence summaries, or ?level=…&area=…&countries=<name>&countries=<name> for an insight.
 */
export async function GET(req: NextRequest) {
  const actor = await getFpActor();
  if (!actor) return new NextResponse("Sign in again.", { status: 401 });
  if (!can(actor.role, "evidence.vet")) return new NextResponse("Only administrators can download evidence for analysis.", { status: 403 });
  const q = req.nextUrl.searchParams;
  const send = (text: string, name: string) =>
    new NextResponse(text, {
      headers: { "Content-Type": "text/plain; charset=utf-8", "Content-Disposition": `attachment; filename="${name}-${new Date().toISOString().slice(0, 10)}.txt"`, "Cache-Control": "private, no-store" },
    });
  const slug = (s: string) => s.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "place";
  const level = q.get("level");
  if (level) {
    try {
      const place = await resolvePlace(level, q.get("area"), q.getAll("countries"), (id) => canAccessCountry(actor.scope, id));
      const pack = await snapshotPack(place);
      await fpAudit(actor, { action: "EXPORT", entityType: "FpSourceDocument", detail: `Vetted evidence for an insight, ${place.area}: ${pack.docs} documents` });
      return send(pack.text, `fp-insight-evidence-${slug(place.area)}`);
    } catch (err) {
      if (err instanceof AiRunError || err instanceof ImportError) return new NextResponse(err.message, { status: 422 });
      throw err;
    }
  }
  const c = q.get("country");
  if (!c) return new NextResponse("Choose a country.", { status: 400 });
  const countryId = c === "global" ? null : c;
  if (!canAccessCountry(actor.scope, countryId)) return new NextResponse("Country not found.", { status: 404 });
  try {
    const pack = await evidencePack(countryId);
    await fpAudit(actor, { action: "EXPORT", entityType: "FpSourceDocument", detail: `Vetted evidence for summaries, ${pack.name}: ${pack.docs} documents` });
    return send(pack.text, `fp-evidence-${slug(pack.name)}`);
  } catch (err) {
    if (err instanceof AiRunError) return new NextResponse(err.message, { status: 422 });
    throw err;
  }
}
