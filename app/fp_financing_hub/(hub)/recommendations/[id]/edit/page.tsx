import { notFound, redirect } from "next/navigation";
import ActionForm from "@/components/fp-hub/ActionForm";
import RecommendationFields from "@/components/fp-hub/RecommendationFields";
import { Notice, PageHeader, Panel } from "@/components/fp-hub/ui";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH } from "@/lib/fp-hub/constants";
import { memberOptions, recValues } from "@/lib/fp-hub/rec-queries";
import { saveRecommendation } from "@/lib/fp-hub/recommendation-actions";
import { recEditable } from "@/lib/fp-hub/recommendations";

export const metadata = { title: "Edit recommendation" };

export default async function EditRecommendationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await prisma.fpRecommendation.findUnique({ where: { id } });
  if (!r) notFound();
  await requireFpPage("data.edit", r.countryId);
  if (!recEditable(r.status)) redirect(`${FP_BASE_PATH}/recommendations/${id}?err=${encodeURIComponent(`${r.ref} must be reopened by a reviewer before editing.`)}`);
  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader title={`Edit ${r.ref}`} back={{ href: `${FP_BASE_PATH}/recommendations/${id}`, label: r.ref }} />
      {r.status === "UNDER_REVIEW" && <Notice tone="warn">This recommendation is under review. Saving changes returns it to draft.</Notice>}
      <Panel>
        <ActionForm action={saveRecommendation} submit="Save draft">
          <RecommendationFields v={recValues(r)} members={await memberOptions()} />
        </ActionForm>
      </Panel>
    </div>
  );
}
