import type { Metadata } from "next";
import HubAsk from "@/components/hp-hub/ai/HubAsk";
import { Breadcrumbs } from "@/components/hp-hub/ui";
import { aiConfigured } from "@/lib/hp-hub/ai";
import { currentAiUser, quotaFor } from "@/lib/hp-hub/ai-access";
import { getCountriesWithCounts } from "@/lib/hp-hub/queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ask HP-Hub",
  description: "Ask a question and get a short answer drawn from the health policy documents in HP-Hub, with links to the sources.",
  alternates: { canonical: "/hp-hub/ask" },
  robots: { index: false, follow: true },
};

export default async function AskPage({ searchParams }: { searchParams: Promise<{ q?: string; country?: string }> }) {
  const sp = await searchParams;
  const countries = (await getCountriesWithCounts()).filter((c) => c.count > 0);
  const initialQuota = aiConfigured() ? await quotaFor(await currentAiUser()) : null;
  const country = countries.some((c) => c.slug === sp.country) ? sp.country! : "";

  return (
    <div className="px-4 sm:px-6 py-8 sm:py-10">
      <div className="max-w-3xl">
        <Breadcrumbs items={[{ label: "HP-Hub", href: "/hp-hub" }, { label: "Ask HP-Hub" }]} />
        <h1 className="mt-4 text-2xl sm:text-3xl font-bold text-brand-navy">Ask HP-Hub</h1>
        <p className="mt-2 mb-6 text-brand-muted">
          Ask about the policies, strategies and evidence catalogued in HP-Hub. The assistant answers from these documents only and
          shows which ones it used. For deeper analysis, talk to Astellic&rsquo;s team.
        </p>
        <HubAsk
          enabled={aiConfigured()}
          initialQuota={initialQuota}
          countries={countries.map((c) => ({ slug: c.slug, name: c.name }))}
          initialQuestion={(sp.q ?? "").slice(0, 600)}
          initialCountry={country}
        />
      </div>
    </div>
  );
}
