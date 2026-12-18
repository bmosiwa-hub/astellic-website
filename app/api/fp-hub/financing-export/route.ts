import { NextRequest, NextResponse } from "next/server";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { fpAudit, getFpActor } from "@/lib/fp-hub/auth";
import { SCOPE_LABELS, STAGE_LABELS, VALIDATION_LABELS } from "@/lib/fp-hub/constants";
import { toCsv } from "@/lib/fp-hub/csv";
import { periodOf } from "@/lib/fp-hub/financing";
import { finFilters, financingInclude, financingWhere } from "@/lib/fp-hub/financing-queries";
import { can } from "@/lib/fp-hub/permissions";
import { countryLabel } from "@/lib/fp-hub/queries";

export const dynamic = "force-dynamic";

/** CSV of the financing database with the page's filters. Amounts are exact, as stored. Audited. */
export async function GET(req: NextRequest) {
  const actor = await getFpActor();
  if (!actor) return new NextResponse("Unauthorised", { status: 401 });
  if (!can(actor.role, "report.export")) return new NextResponse("Your role can't export data.", { status: 403 });
  const f = finFilters(Object.fromEntries(req.nextUrl.searchParams));
  const rows = await prisma.fpFinancingRecord.findMany({
    where: financingWhere(actor, f),
    include: { ...financingInclude, reviewedBy: { select: { user: { select: { name: true } } } } },
    orderBy: [{ country: { sortOrder: "asc" } }, { ref: "asc" }],
    take: 50_000,
  });
  const head = [
    "Record ID", "Version", "Country", "Period", "Period type", "Financing stage", "Scope", "Funding source", "Source type",
    "Agent / channel", "Recipient", "Instrument", "On budget", "Expenditure category",
    "Amount as reported", "Reported currency", "Converted amount", "Converted currency", "Exchange rate", "Rate date", "Rate source",
    "Document ID", "Document title", "Location", "Evidence ID", "Validation status", "Reviewer", "Date reviewed", "Notes",
  ];
  const data = rows.map((r) => [
    r.ref, r.version, countryLabel(r.country), periodOf(r), r.financialYear ? "Financial year" : "As reported",
    STAGE_LABELS[r.stage as keyof typeof STAGE_LABELS], SCOPE_LABELS[r.scope], r.source.name, r.source.sourceType,
    r.agent?.name, r.recipient, r.instrument, r.onBudget === null ? "" : r.onBudget ? "Yes" : "No", r.expenditureCategory,
    r.originalAmount.toString(), r.originalCurrency, r.convertedAmount?.toString(), r.convertedCurrency, r.exchangeRate?.toString(), r.exchangeRateDate, r.exchangeRateSource,
    r.document.ref, r.document.title, r.locator, r.extract?.ref, VALIDATION_LABELS[r.status], r.reviewedBy?.user.name, r.reviewedAt, r.notes,
  ]);
  await fpAudit(actor, { action: "EXPORT", entityType: "FpFinancingRecord", detail: `Financing CSV: ${rows.length} rows; filters ${JSON.stringify(f)}` });
  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(toCsv(head, data), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="fp-hub-financing-${stamp}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
