import { notFound, redirect } from "next/navigation";
import FinancingForm from "@/components/fp-hub/FinancingForm";
import { PageHeader, Panel } from "@/components/fp-hub/ui";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH } from "@/lib/fp-hub/constants";
import { canEditStatus } from "@/lib/fp-hub/financing";
import { recordInitial, requirementInitial } from "@/lib/fp-hub/financing-form-data";
import { formOptions } from "@/lib/fp-hub/financing-queries";

export const metadata = { title: "Edit financing record" };

export default async function EditFinancingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await prisma.fpFinancingRecord.findUnique({ where: { id } });
  const q = r ? null : await prisma.fpFinancingRequirement.findUnique({ where: { id } });
  const row = r ?? q;
  if (!row) notFound();
  const actor = await requireFpPage("data.edit", row.countryId);
  if (!canEditStatus(row.status)) redirect(`${FP_BASE_PATH}/financing/${id}?err=${encodeURIComponent(`${row.ref} is locked. Create a new version instead.`)}`);
  const options = await formOptions(actor);
  return (
    <div className="space-y-6 max-w-5xl">
      <PageHeader title={`Edit ${row.ref}`} description="Saving sends it back for review. The previous values are kept in the validation history." back={{ href: `${FP_BASE_PATH}/financing/${id}`, label: row.ref }} />
      <Panel>
        <FinancingForm kind={r ? "record" : "requirement"} options={options} initial={r ? recordInitial(r) : requirementInitial(q!)} submitLabel="Save changes" />
      </Panel>
    </div>
  );
}
