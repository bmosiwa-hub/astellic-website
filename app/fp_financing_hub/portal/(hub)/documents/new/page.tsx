import DocumentForm from "@/components/fp-hub/DocumentForm";
import { Notice, PageHeader, Panel } from "@/components/fp-hub/ui";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH } from "@/lib/fp-hub/constants";
import { can } from "@/lib/fp-hub/permissions";
import { countryLabel, visibleCountries } from "@/lib/fp-hub/queries";
import { fpBlobToken, fpUploadPrefix } from "@/lib/fp-hub/storage";

export const metadata = { title: "Add document" };

export default async function NewDocumentPage({ searchParams }: { searchParams: Promise<{ country?: string }> }) {
  const actor = await requireFpPage("evidence.upload");
  const sp = await searchParams;
  const countries = await visibleCountries(actor.scope);
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Add document" back={{ href: `${FP_BASE_PATH}/documents`, label: "Evidence library" }} />
      {!fpBlobToken() && <Notice tone="error">File storage is not configured on this server, so files can&rsquo;t be uploaded. Web links can still be added.</Notice>}
      <Panel>
        <DocumentForm
          countries={countries.map((c) => ({ id: c.id, label: countryLabel(c) }))}
          uploadPrefix={fpUploadPrefix()}
          canAuthoriseAi={can(actor.role, "ai.authorise")}
          defaultCountryId={sp.country}
        />
      </Panel>
    </div>
  );
}
