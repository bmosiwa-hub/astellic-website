import { notFound } from "next/navigation";
import FinancingForm, { type FinInitial } from "@/components/fp-hub/FinancingForm";
import { Notice, PageHeader, Panel } from "@/components/fp-hub/ui";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH, LOCATOR_LABELS } from "@/lib/fp-hub/constants";
import { valueLine } from "@/lib/fp-hub/evidence-queries";
import { REQUIREMENT_KINDS } from "@/lib/fp-hub/financing";
import { evidenceInitial, recordInitial, requirementInitial } from "@/lib/fp-hub/financing-form-data";
import { formOptions } from "@/lib/fp-hub/financing-queries";

export const metadata = { title: "Record a figure" };

export default async function NewFinancingPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const actor = await requireFpPage("data.edit");
  let kind: "record" | "requirement" = sp.type === "requirement" ? "requirement" : "record";
  let initial: FinInitial = { countryId: sp.country };
  let evidence: { ref: string; line: string; quote: string | null; locator: string } | undefined;
  let title = kind === "record" ? "Record a financing figure" : "Record a costed requirement";
  let problem: string | null = null;

  if (sp.extract) {
    const e = await prisma.fpEvidenceExtract.findUnique({ where: { id: sp.extract } });
    if (!e) notFound();
    await requireFpPage("data.edit", e.countryId);
    if (REQUIREMENT_KINDS.includes(e.kind) && sp.type !== "record") kind = "requirement";
    title = kind === "record" ? `Financing record from ${e.ref}` : `Costed requirement from ${e.ref}`;
    const value = ((e.currentValue ?? e.originalValue) as Record<string, string | null>) ?? {};
    if (e.status !== "APPROVED" && e.status !== "AMENDED") problem = `${e.ref} isn't validated yet. It must be approved before it can become a ${kind === "record" ? "financing record" : "requirement"}.`;
    initial = evidenceInitial({ id: e.id, kind: e.kind, countryId: e.countryId, documentId: e.documentId, locator: e.locator, value });
    evidence = { ref: e.ref, line: valueLine(value) || value.text || e.summary, quote: e.quote, locator: `${LOCATOR_LABELS[e.locatorType] ?? ""} ${e.locator}`.trim() };
    const already = await prisma.fpFinancingRecord.findFirst({ where: { extractId: e.id, status: { not: "SUPERSEDED" } }, select: { ref: true } });
    if (already) problem = `${e.ref} is already recorded as ${already.ref}. Record another only if the entry holds a second figure.`;
  } else if (sp.supersedes) {
    const r = await prisma.fpFinancingRecord.findUnique({ where: { id: sp.supersedes } });
    const q = r ? null : await prisma.fpFinancingRequirement.findUnique({ where: { id: sp.supersedes } });
    const row = r ?? q;
    if (!row) notFound();
    await requireFpPage("data.edit", row.countryId);
    kind = r ? "record" : "requirement";
    initial = { ...(r ? recordInitial(r) : requirementInitial(q!)), id: undefined, supersedesId: row.id, basis: undefined };
    title = `New version of ${row.ref}`;
  }

  const options = await formOptions(actor);
  return (
    <div className="space-y-6 max-w-5xl">
      <PageHeader title={title} back={{ href: `${FP_BASE_PATH}/financing${kind === "requirement" ? "/requirements" : ""}`, label: "Financing database" }} />
      {problem && <Notice tone="warn">{problem}</Notice>}
      {initial.supersedesId && (
        <Notice>
          The approved version stays in force until this one is approved by another reviewer. It is then marked as superseded, and both stay on record.
        </Notice>
      )}
      <Panel>
        <FinancingForm kind={kind} options={options} initial={initial} evidence={evidence} submitLabel={initial.supersedesId ? "Save new version" : "Save for review"} />
      </Panel>
    </div>
  );
}
