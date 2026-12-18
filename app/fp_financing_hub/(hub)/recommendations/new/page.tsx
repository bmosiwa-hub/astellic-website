import ActionForm from "@/components/fp-hub/ActionForm";
import RecommendationFields from "@/components/fp-hub/RecommendationFields";
import { PageHeader, Panel } from "@/components/fp-hub/ui";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH } from "@/lib/fp-hub/constants";
import { countryLabel, visibleCountries } from "@/lib/fp-hub/queries";
import { memberOptions } from "@/lib/fp-hub/rec-queries";
import { saveRecommendation } from "@/lib/fp-hub/recommendation-actions";

export const metadata = { title: "New recommendation" };

export default async function NewRecommendationPage({ searchParams }: { searchParams: Promise<{ country?: string }> }) {
  const actor = await requireFpPage("data.edit");
  const sp = await searchParams;
  const [countries, members] = await Promise.all([visibleCountries(actor.scope), memberOptions()]);
  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader title="New recommendation" back={{ href: `${FP_BASE_PATH}/recommendations`, label: "Recommendations" }} />
      <Panel>
        <ActionForm action={saveRecommendation} submit="Save draft">
          <RecommendationFields v={{ countryId: sp.country ?? null }} countries={countries.map((c) => ({ id: c.id, label: countryLabel(c) }))} members={members} />
        </ActionForm>
      </Panel>
    </div>
  );
}
