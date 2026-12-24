import Link from "next/link";
import AnalysePanel from "@/components/fp-hub/AnalysePanel";
import InsightChart from "@/components/fp-hub/InsightChart";
import { InsightReview, PublishAll } from "@/components/fp-hub/InsightReview";
import InsightSources, { type SourceDoc } from "@/components/fp-hub/InsightSources";
import { Notice, PageHeader, Panel, fmtDate } from "@/components/fp-hub/ui";
import { fpAiConfigured } from "@/lib/fp-hub/ai-extract";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH, FP_PUBLIC_PATH, INSIGHT_THEMES } from "@/lib/fp-hub/constants";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { collectAnalyses, scopeStates } from "@/lib/fp-hub/insight-engine";
import type { InsightChart as Chart, InsightSource } from "@/lib/fp-hub/insights";
import { aiAssistAllowed, can, canAccessCountry } from "@/lib/fp-hub/permissions";

export const metadata = { title: "Evidence summaries" };
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export default async function SummariesPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const actor = await requireFpPage("workspace.view");
  const show = (await searchParams).show;
  const status = show === "published" ? "PUBLISHED" : show === "rejected" ? "REJECTED" : "DRAFT";
  if (fpAiConfigured()) await collectAnalyses().catch((e) => console.error("[fp-hub/insights] collect on view failed", e));

  const countryWhere = actor.scope.allCountries ? {} : { OR: [{ countryId: { in: actor.scope.countryIds } }, { countryId: null }] };
  const [states, rows, counts, docs] = await Promise.all([
    scopeStates(),
    prisma.fpInsight.findMany({ where: { status, ...countryWhere }, include: { country: { select: { name: true } } }, orderBy: [{ countryId: { sort: "asc", nulls: "last" } }, { ref: "asc" }], take: 200 }),
    prisma.fpInsight.groupBy({ by: ["status"], where: countryWhere, _count: true }),
    prisma.fpSourceDocument.findMany({ where: { deletedAt: null, vettedAt: { not: null } }, select: { id: true, ref: true, title: true, publisher: true, publicationYear: true } }),
  ]);
  const count = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  const docMap: Record<string, SourceDoc> = Object.fromEntries(docs.map((d) => [d.ref, { ref: d.ref, title: d.title, publisher: d.publisher, year: d.publicationYear, href: `${FP_BASE_PATH}/documents/${d.id}` }]));
  const canDecide = can(actor.role, "evidence.vet");
  const gate = aiAssistAllowed(actor, fpAiConfigured(), "ask");
  const tab = (key: string, label: string, on: boolean) => (
    <Link key={key} href={`${FP_BASE_PATH}/summaries${key ? `?show=${key}` : ""}`} className={`rounded-full border px-3 py-1 text-xs font-semibold ${on ? "border-brand-navy bg-brand-navy text-white" : "border-gray-300 text-brand-navy hover:border-brand-navy"}`}>
      {label}
    </Link>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Evidence summaries"
        description={
          <>
            Single findings and evidence gaps drawn from vetted evidence, one point each. They arrive as drafts; the ones you publish appear on the public{" "}
            <Link href={`${FP_PUBLIC_PATH}/summaries`} className="text-brand-teal hover:underline">
              summaries page
            </Link>
            . The full picture for a place is an{" "}
            <Link href={`${FP_BASE_PATH}/insights`} className="text-brand-teal hover:underline">
              insight
            </Link>
            .
          </>
        }
      />
      <Panel title="Analysis">
        {!gate.ok && canDecide && <Notice tone="warn">{gate.reason}</Notice>}
        <AnalysePanel
          canRun={canDecide && gate.ok}
          scopes={states.filter((s) => canAccessCountry(actor.scope, s.countryId)).map((s) => ({ ...s, lastFinished: s.lastFinished ? fmtDate(s.lastFinished) : null }))}
        />
        {fpAiConfigured() && <p className="mt-3 text-xs text-brand-muted">Newly vetted evidence is also picked up automatically every day; the results appear here when they are ready.</p>}
      </Panel>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {tab("", `Drafts (${count("DRAFT")})`, status === "DRAFT")}
          {tab("published", `Published (${count("PUBLISHED")})`, status === "PUBLISHED")}
          {tab("rejected", `Rejected (${count("REJECTED")})`, status === "REJECTED")}
        </div>
        {status === "DRAFT" && canDecide && <PublishAll ids={rows.filter((r) => !r.warnings.length).map((r) => r.id)} />}
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-brand-muted">{status === "DRAFT" ? "No drafts waiting. Vet some evidence, then run the analysis." : "None."}</p>
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-2">
          {rows.map((r) => {
            const chart = r.chart as Chart | null;
            return (
              <InsightReview
                key={r.id}
                canDecide={canDecide}
                i={{
                  id: r.id,
                  ref: r.ref,
                  status: r.status,
                  kind: r.kind,
                  theme: INSIGHT_THEMES[r.theme] ?? r.theme,
                  country: r.country?.name ?? "Global",
                  headline: r.headline,
                  body: r.body,
                  implication: r.implication,
                  replaces: r.replacesRef,
                  edited: r.edited,
                  warnings: r.warnings,
                  evidence: (
                    <>
                      {chart && <InsightChart chart={chart} />}
                      <InsightSources sources={r.sources as unknown as InsightSource[]} chart={chart} docs={docMap} />
                    </>
                  ),
                }}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
