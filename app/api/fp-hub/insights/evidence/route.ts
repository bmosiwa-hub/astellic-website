import { NextRequest, NextResponse } from "next/server";
import { AiRunError } from "@/lib/fp-hub/ai-extract";
import { fpAudit, getFpActor } from "@/lib/fp-hub/auth";
import { evidencePack } from "@/lib/fp-hub/insight-engine";
import { can, canAccessCountry } from "@/lib/fp-hub/permissions";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** ?country=<id|global>. The country's vetted, non-confidential evidence as a text file, to analyse outside the hub. */
export async function GET(req: NextRequest) {
  const actor = await getFpActor();
  if (!actor) return new NextResponse("Sign in again.", { status: 401 });
  if (!can(actor.role, "evidence.vet")) return new NextResponse("Only administrators can download evidence for analysis.", { status: 403 });
  const c = req.nextUrl.searchParams.get("country");
  if (!c) return new NextResponse("Choose a country.", { status: 400 });
  const countryId = c === "global" ? null : c;
  if (!canAccessCountry(actor.scope, countryId)) return new NextResponse("Country not found.", { status: 404 });
  try {
    const pack = await evidencePack(countryId);
    await fpAudit(actor, { action: "EXPORT", entityType: "FpSourceDocument", detail: `Vetted evidence for analysis, ${pack.name}: ${pack.docs} documents` });
    const file = `fp-evidence-${pack.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${new Date().toISOString().slice(0, 10)}.txt`;
    return new NextResponse(pack.text, {
      headers: { "Content-Type": "text/plain; charset=utf-8", "Content-Disposition": `attachment; filename="${file}"`, "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    if (err instanceof AiRunError) return new NextResponse(err.message, { status: 422 });
    throw err;
  }
}
