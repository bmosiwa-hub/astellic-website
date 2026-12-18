import Link from "next/link";
import WebSearchPanel from "@/components/fp-hub/WebSearchPanel";
import { Notice, PageHeader, Panel } from "@/components/fp-hub/ui";
import { fpAiConfigured } from "@/lib/fp-hub/ai-extract";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { DOC_TYPE_LABELS, FP_BASE_PATH } from "@/lib/fp-hub/constants";
import { aiAssistAllowed } from "@/lib/fp-hub/permissions";
import { countryLabel, visibleCountries } from "@/lib/fp-hub/queries";

export const metadata = { title: "Search online" };

export default async function SearchOnlinePage({ searchParams }: { searchParams: Promise<{ q?: string; country?: string }> }) {
  const actor = await requireFpPage("workspace.view");
  const sp = await searchParams;
  const gate = aiAssistAllowed(actor, fpAiConfigured(), "search");
  const countries = await visibleCountries(actor.scope);
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title="Search online"
        description="Find public evidence on the web: budgets, expenditure reports, FP2030 commitments, scorecards and studies. Add the useful ones to the evidence library, where their text can be read, questioned and recorded."
        actions={
          <Link href={`${FP_BASE_PATH}/documents/new`} className="text-sm font-semibold text-brand-teal hover:underline">
            Upload a file or paste a link →
          </Link>
        }
      />
      {!gate.ok ? (
        <Notice tone="warn">{gate.reason}</Notice>
      ) : (
        <Panel>
          <WebSearchPanel
            countries={countries.map((c) => ({ id: c.id, label: countryLabel(c), named: !!c.name }))}
            base={FP_BASE_PATH}
            docTypeLabels={DOC_TYPE_LABELS}
            initialRequest={sp.q?.slice(0, 1500) ?? ""}
            initialCountryId={sp.country && countries.some((c) => c.id === sp.country && c.name) ? sp.country : ""}
          />
        </Panel>
      )}
    </div>
  );
}
