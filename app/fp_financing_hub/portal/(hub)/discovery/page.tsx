import Link from "next/link";
import CandidateList from "@/components/fp-hub/CandidateList";
import DeepSearchPanel from "@/components/fp-hub/DeepSearchPanel";
import { Notice, PageHeader, Panel, fmtDate } from "@/components/fp-hub/ui";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { fpAiConfigured } from "@/lib/fp-hub/ai-extract";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { DOC_TYPE_LABELS, FP_BASE_PATH, FP_PUBLIC_PATH } from "@/lib/fp-hub/constants";
import { collectWeeklyRuns, type DiscoveryTask } from "@/lib/fp-hub/discovery";
import { aiAssistAllowed, can, countryFilter } from "@/lib/fp-hub/permissions";
import { countryLabel, visibleCountries } from "@/lib/fp-hub/queries";

export const metadata = { title: "New documents" };
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const TRIGGER = { WEEKLY: "Weekly (Monday)", MANUAL: "Deep search" } as const;
const STATUS = { SUBMITTED: "Searching in the background", RUNNING: "Running", COMPLETED: "Finished", FAILED: "Failed" } as const;

const CAT = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Blantyre", weekday: "long", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Next Monday 08:00 Central Africa time (06:00 UTC). */
function nextWeekly(now = new Date()): Date {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 6, 0, 0));
  const add = (1 - d.getUTCDay() + 7) % 7;
  d.setUTCDate(d.getUTCDate() + add);
  if (d <= now) d.setUTCDate(d.getUTCDate() + 7);
  return d;
}

export default async function DiscoveryPage({ searchParams }: { searchParams: Promise<{ country?: string }> }) {
  const actor = await requireFpPage("workspace.view");
  const sp = await searchParams;
  const configured = fpAiConfigured();
  // Pick up a finished weekly search now rather than waiting for the daily collection.
  if (configured) await collectWeeklyRuns().catch((e) => console.error("[fp-hub/discovery] collect on view failed", e));

  const countries = await visibleCountries(actor.scope);
  const countryId = sp.country && countries.some((c) => c.id === sp.country) ? sp.country : sp.country === "global" ? "global" : "";
  const where =
    countryId === "global" ? { countryId: null } : countryId ? { countryId } : actor.scope.allCountries ? {} : { OR: [countryFilter(actor.scope), { countryId: null }] };
  const [pending, runs, counts] = await Promise.all([
    prisma.fpCandidate.findMany({ where: { status: "PENDING", ...where }, orderBy: { createdAt: "desc" }, take: 300, include: { country: true } }),
    prisma.fpDiscoveryRun.findMany({ orderBy: { startedAt: "desc" }, take: 6 }),
    prisma.fpCandidate.groupBy({ by: ["status"], _count: true }),
  ]);
  const count = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  const gate = aiAssistAllowed(actor, configured, "search");
  const lastManual = runs.find((r) => r.trigger === "MANUAL" && r.status === "RUNNING" && r.startedById === actor.memberId);
  const resume = lastManual ? { id: lastManual.id, tasks: lastManual.tasks as unknown as DiscoveryTask[] } : null;
  const canDecide = can(actor.role, "data.review");
  const tab = (id: string, label: string) => (
    <Link
      key={id || "all"}
      href={`${FP_BASE_PATH}/discovery${id ? `?country=${id}` : ""}`}
      className={`rounded-full border px-3 py-1 text-xs font-semibold ${countryId === id ? "border-brand-navy bg-brand-navy text-white" : "border-gray-300 text-brand-navy hover:border-brand-navy"}`}
    >
      {label}
    </Link>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="New documents"
        description={
          <>
            Every Monday at 08:00 (Central Africa time) the hub searches the web in depth for new evidence on family planning financing, for each named country and globally.
            What it finds waits here. <strong>Accept</strong> adds a document to the evidence library and the{" "}
            <Link href={FP_PUBLIC_PATH} className="text-brand-teal hover:underline">
              public library
            </Link>
            ; <strong>Reject</strong> removes it from this list, and it won&rsquo;t be suggested again.
          </>
        }
      />

      <Panel title="Deep search">
        {gate.ok ? <DeepSearchPanel resume={resume} /> : <Notice tone="warn">{gate.reason}</Notice>}
        <div className="mt-4 border-t border-gray-100 pt-3 text-xs text-brand-muted space-y-1">
          <p>
            Next automatic search: <strong className="text-brand-navy">{CAT.format(nextWeekly())} Central Africa time</strong>.{" "}
            {!configured && "It will be skipped while AI features are switched off."}
          </p>
          {runs.length > 0 && (
            <ul className="space-y-0.5">
              {runs.map((r) => {
                const tasks = r.tasks as unknown as DiscoveryTask[];
                const failed = tasks.filter((t) => t.status === "FAILED").length;
                return (
                  <li key={r.id}>
                    {fmtDate(r.startedAt, true)} · {TRIGGER[r.trigger]} · {STATUS[r.status]}
                    {r.status === "COMPLETED" && ` · ${r.added} new of ${r.found} found`}
                    {failed > 0 && ` · ${failed} of ${tasks.length} searches failed`}
                    {r.error && ` · ${r.error}`}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Panel>

      <Panel title={`Waiting for review (${count("PENDING")})`}>
        <div className="mb-4 flex flex-wrap gap-2">
          {tab("", "All")}
          {countries.filter((c) => c.name).map((c) => tab(c.id, countryLabel(c)))}
          {tab("global", "Global")}
        </div>
        {!canDecide && <p className="mb-3 text-xs text-brand-muted">Only reviewers and administrators can accept or reject documents.</p>}
        <CandidateList
          items={pending.map((c) => ({
            id: c.id,
            url: c.url,
            title: c.title,
            publisher: c.publisher,
            year: c.year,
            docType: c.docType,
            country: c.country ? countryLabel(c.country) : null,
            topic: c.topic,
            summary: c.summary,
            keyPoints: c.keyPoints,
            found: fmtDate(c.createdAt),
          }))}
          base={FP_BASE_PATH}
          docTypeLabels={DOC_TYPE_LABELS}
          canDecide={canDecide}
        />
        <p className="mt-4 text-xs text-brand-muted">
          So far: {count("ACCEPTED")} accepted, {count("REJECTED")} rejected. Titles, publishers, years and key points come from search results; check them against the
          document when you record evidence from it.
        </p>
      </Panel>
    </div>
  );
}
