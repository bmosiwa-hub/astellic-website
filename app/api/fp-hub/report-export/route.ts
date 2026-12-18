import { NextRequest, NextResponse } from "next/server";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { fpAudit, getFpActor } from "@/lib/fp-hub/auth";
import { can, canAccessCountry } from "@/lib/fp-hub/permissions";
import { countryLabel } from "@/lib/fp-hub/queries";
import { toDocx, toPdf, type ExportInput } from "@/lib/fp-hub/report-export";
import { fileStem, reportFlags, REPORT_TYPES, type Citation, type ReportSection } from "@/lib/fp-hub/report-model";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Downloads a report as Word or PDF. Controlled: needs report.export and access to every country covered. Audited. */
export async function GET(req: NextRequest) {
  const actor = await getFpActor();
  if (!actor) return new NextResponse("Unauthorised", { status: 401 });
  if (!can(actor.role, "report.export")) return new NextResponse("Your role can't export reports.", { status: 403 });
  const format = req.nextUrl.searchParams.get("format");
  if (format !== "docx" && format !== "pdf") return new NextResponse("Unknown format.", { status: 400 });
  const r = await prisma.fpReport.findUnique({ where: { id: req.nextUrl.searchParams.get("id") ?? "" }, include: { country: true } });
  if (!r) return new NextResponse("Not found", { status: 404 });
  const covered = r.countryId ? [r.countryId] : r.countryIds;
  if (!covered.every((c) => canAccessCountry(actor.scope, c))) return new NextResponse("Not found", { status: 404 });

  const sections = r.sections as unknown as ReportSection[];
  const citations = r.citations as unknown as Citation[];
  const countries = r.country ? countryLabel(r.country) : (await prisma.fpCountry.findMany({ where: { id: { in: r.countryIds } }, orderBy: { sortOrder: "asc" } })).map(countryLabel).join(", ");
  const input: ExportInput = {
    title: r.title,
    typeLabel: REPORT_TYPES[r.type] ?? r.type,
    countries,
    version: r.version,
    status: r.status,
    date: r.updatedAt,
    sections,
    citations,
    flags: reportFlags(sections, new Map(citations.map((c) => [c.ref, c.status === "not found" ? null : c]))),
  };
  const body = format === "docx" ? await toDocx(input) : await toPdf(input);
  const name = `${fileStem(r.title, r.version)}${r.status === "FINAL" ? "" : "-DRAFT"}.${format}`;
  await fpAudit(actor, { action: "EXPORT", entityType: "FpReport", entityId: r.id, detail: `${format.toUpperCase()} · version ${r.version} · ${r.status}` });
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "Content-Type": format === "docx" ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/pdf",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
