import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import HubFilterPanel from "@/components/hp-hub/HubFilterPanel";
import { DocumentList } from "@/components/hp-hub/DocumentList";
import HubAsk from "@/components/hp-hub/ai/HubAsk";
import { aiConfigured } from "@/lib/hp-hub/ai";
import { currentAiUser, quotaFor } from "@/lib/hp-hub/ai-access";
import { countPublicDocuments, getFilterPanelProps, getRecentDocuments } from "@/lib/hp-hub/queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: "Health Policy Intelligence Hub (HP-Hub) | Astellic" },
  description: "Discover the policies, strategies, guidelines and evidence shaping health systems across Africa.",
  alternates: { canonical: "/hp-hub" },
};


export default async function HpHubHome() {
  const [total, recent, panelData] = await Promise.all([
    countPublicDocuments(),
    getRecentDocuments(8),
    getFilterPanelProps(),
  ]);
  const aiQuota = aiConfigured() ? await quotaFor(await currentAiUser()) : null;

  return (
    <>
      {/* ── A. Hero ─────────────────────────────────────────────────────────── */}
      <section className="bg-brand-navy px-4 sm:px-6 pt-10 pb-12 md:pt-16 md:pb-16">
        <div className="max-w-3xl mx-auto text-center">
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold leading-tight mb-3 text-brand-gold">Health Policy Intelligence Hub</h1>
          <p className="text-white text-base sm:text-lg leading-relaxed max-w-2xl mx-auto">
            Welcome to HP-Hub! Here you can find health policy evidence, explore what it means, ask questions that matter to
            you, and discover insights to inform your work.
          </p>
        </div>
      </section>


      {/* ── Find documents: the filters, in plain view on every screen size ── */}
      {panelData && (
        <section aria-labelledby="find-documents" className="px-4 sm:px-6 pt-10 sm:pt-12">
          <div className="max-w-6xl mx-auto">
            <h2 id="find-documents" className="text-xl sm:text-2xl font-bold text-brand-navy mb-1">
              Find documents
            </h2>
            <p className="text-sm text-brand-muted mb-5">Search by keyword, or choose a country, theme or document type.</p>
            <div className="rounded-lg border border-gray-200 bg-brand-light px-4 py-5 sm:px-6 sm:py-6">
              <Suspense>
                <HubFilterPanel data={panelData} idPrefix="home" variant="bar" />
              </Suspense>
            </div>
          </div>
        </section>
      )}

      {/* ── Ask a question: AI answers drawn from the documents ───────────── */}
      {aiConfigured() && (
        <section aria-labelledby="ask" className="px-4 sm:px-6 pt-10 sm:pt-12">
          <div className="max-w-6xl mx-auto">
            <h2 id="ask" className="text-xl sm:text-2xl font-bold text-brand-navy mb-1">
              Ask a question
            </h2>
            <p className="text-sm text-brand-muted mb-5">
              Get a short answer drawn from the documents in HP-Hub, with links to the sources, then ask follow-up questions.
            </p>
            <div className="rounded-lg border border-gray-200 bg-brand-light px-4 py-5 sm:px-6 sm:py-6 max-w-4xl">
              <HubAsk compact enabled countries={[]} initialQuota={aiQuota} />
            </div>
          </div>
        </section>
      )}

      <div className="px-4 sm:px-6 py-12 sm:py-16 space-y-14 sm:space-y-16">
        {/* ── B. Recently added ────────────────────────────────────────────── */}
        <section aria-labelledby="recent" className="max-w-6xl mx-auto">
          {recent.length > 0 ? (
            <>
              <div className="flex items-baseline justify-between gap-4 mb-1">
                <h2 id="recent" className="text-xl sm:text-2xl font-bold text-brand-navy">
                  Recently added
                </h2>
                {total > recent.length && (
                  <Link href="/hp-hub/search?sort=added" className="text-sm font-semibold text-brand-teal hover:text-brand-navy">
                    View all {total.toLocaleString("en-GB")} →
                  </Link>
                )}
              </div>
              <DocumentList docs={recent} showCountry />
            </>
          ) : (
            <div className="rounded-lg border border-gray-200 px-5 py-6 sm:px-8 sm:py-7 sm:flex sm:items-center sm:justify-between sm:gap-8">
              <div>
                <h2 id="recent" className="text-lg font-bold text-brand-navy">
                  The collection is being curated
                </h2>
                <p className="text-[15px] text-brand-muted leading-relaxed mt-1 max-w-2xl">
                  We&rsquo;re actively sourcing, cataloguing and verifying health-policy documents. Published documents will appear
                  here as soon as they&rsquo;re ready.
                </p>
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-2 mt-4 sm:mt-0 shrink-0 text-sm font-semibold">
                <Link href="/hp-hub/themes" className="text-brand-teal hover:text-brand-navy">
                  Browse themes
                </Link>
                <Link href="/hp-hub/submit" className="text-brand-teal hover:text-brand-navy">
                  Submit a document
                </Link>
              </div>
            </div>
          )}
        </section>

        {/* ── C. Contribute ────────────────────────────────────────────────── */}
        <section aria-labelledby="contribute" className="max-w-6xl mx-auto border-t border-gray-200 pt-10 sm:flex sm:items-center sm:justify-between sm:gap-8">
          <div>
            <h2 id="contribute" className="text-lg font-bold text-brand-navy">
              Help expand the health-policy evidence base
            </h2>
            <p className="text-[15px] text-brand-muted leading-relaxed mt-1">
              Have a policy, strategy, guideline or report that isn&rsquo;t in HP-Hub? Share it with us.
            </p>
            <Link href="/hp-hub/about" className="inline-block mt-2 py-1 text-sm font-semibold text-brand-teal hover:text-brand-navy">
              About HP-Hub →
            </Link>
          </div>
          <Link
            href="/hp-hub/submit"
            className="mt-4 sm:mt-0 shrink-0 inline-flex items-center justify-center h-11 px-5 rounded border border-brand-navy text-brand-navy text-sm font-semibold hover:bg-brand-navy hover:text-white transition-colors"
          >
            Submit a document
          </Link>
        </section>
      </div>
    </>
  );
}
