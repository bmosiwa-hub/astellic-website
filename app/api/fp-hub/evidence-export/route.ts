import { NextRequest, NextResponse } from "next/server";
import { fpAudit, getFpActor } from "@/lib/fp-hub/auth";
import { DOC_TYPE_LABELS, EXTRACT_KIND_LABELS, LOCATOR_LABELS, STATEMENT_LABELS, VALIDATION_LABELS } from "@/lib/fp-hub/constants";
import { toCsv } from "@/lib/fp-hub/csv";
import { effectiveValue, listRegister, pubDate, registerFilters, valueLine } from "@/lib/fp-hub/evidence-queries";
import { can } from "@/lib/fp-hub/permissions";
import { countryLabel } from "@/lib/fp-hub/queries";

export const dynamic = "force-dynamic";

/** CSV of the evidence register with the same filters as the page. Export is permission-controlled and audited. */
export async function GET(req: NextRequest) {
  const actor = await getFpActor();
  if (!actor) return new NextResponse("Unauthorised", { status: 401 });
  if (!can(actor.role, "report.export")) return new NextResponse("Your role can't export data.", { status: 403 });
  const f = registerFilters(Object.fromEntries(req.nextUrl.searchParams));
  const rows = await listRegister(actor.scope, f, 20_000);

  const head = [
    "Evidence ID",
    "Country",
    "Document ID",
    "Document title",
    "Publisher",
    "Publication date",
    "Financial or reporting period",
    "Document type",
    "Thematic category",
    "Source URL or file",
    "Location type",
    "Page, table, sheet or row reference",
    "Kind",
    "Statement type",
    "Extracted information",
    "Structured value",
    "Verbatim quote",
    "Origin",
    "Validation status",
    "Reviewer",
    "Date reviewed",
    "Confidence rating",
    "Notes",
  ];
  const data = rows.map((r) => [
    r.ref,
    r.country ? countryLabel(r.country) : "Global",
    r.document.ref,
    r.document.title,
    r.document.publisher,
    pubDate(r.document),
    r.document.reportingPeriod,
    DOC_TYPE_LABELS[r.document.docType],
    r.thematicCategory,
    r.document.sourceUrl ?? r.document.fileName,
    LOCATOR_LABELS[r.locatorType],
    r.locator,
    EXTRACT_KIND_LABELS[r.kind],
    STATEMENT_LABELS[r.statementType],
    r.summary,
    valueLine(effectiveValue(r)),
    r.quote,
    r.origin === "AI_EXTRACTED" ? "AI-suggested" : r.origin === "MANUAL" ? "Manual" : "Imported",
    VALIDATION_LABELS[r.status],
    r.reviewer?.user.name,
    r.reviewedAt,
    r.confidence,
    r.notes,
  ]);
  await fpAudit(actor, { action: "EXPORT", entityType: "FpEvidenceExtract", detail: `Evidence register CSV: ${rows.length} rows; filters ${JSON.stringify(f)}` });
  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(toCsv(head, data), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="fp-hub-evidence-register-${stamp}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
