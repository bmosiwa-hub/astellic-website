import Link from "next/link";
import AskPanel from "@/components/fp-hub/AskPanel";
import { Notice, PageHeader, Panel } from "@/components/fp-hub/ui";
import { fpAiConfigured } from "@/lib/fp-hub/ai-extract";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH, VALIDATION_LABELS } from "@/lib/fp-hub/constants";
import { aiAssistAllowed } from "@/lib/fp-hub/permissions";
import { countryLabel, visibleCountries } from "@/lib/fp-hub/queries";

export const metadata = { title: "Ask the evidence" };

export default async function AskPage({ searchParams }: { searchParams: Promise<{ country?: string }> }) {
  const actor = await requireFpPage("workspace.view");
  const sp = await searchParams;
  const gate = aiAssistAllowed(actor, fpAiConfigured(), "ask");
  const countries = await visibleCountries(actor.scope);
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title="Ask the evidence"
        description="Ask questions about the documents and evidence entries in the library. Answers quote their sources, and every quote is checked against the original text."
        actions={
          <Link href={`${FP_BASE_PATH}/search`} className="text-sm font-semibold text-brand-teal hover:underline">
            Search online for more evidence →
          </Link>
        }
      />
      {!gate.ok ? (
        <Notice tone="warn">{gate.reason}</Notice>
      ) : (
        <Panel>
          <AskPanel
            countries={countries.map((c) => ({ id: c.id, label: countryLabel(c) }))}
            base={FP_BASE_PATH}
            statusLabels={VALIDATION_LABELS}
            initialCountryId={sp.country && countries.some((c) => c.id === sp.country) ? sp.country : ""}
          />
        </Panel>
      )}
    </div>
  );
}
