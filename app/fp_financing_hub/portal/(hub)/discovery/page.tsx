import Link from "next/link";
import CandidateList from "@/components/fp-hub/CandidateList";
import VetUploads from "@/components/fp-hub/VetUploads";
import { PageHeader, Panel, fmtDate } from "@/components/fp-hub/ui";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { DOC_TYPE_LABELS, FP_BASE_PATH } from "@/lib/fp-hub/constants";
import type { DiscoveryTask } from "@/lib/fp-hub/discovery";
import { can, countryFilter } from "@/lib/fp-hub/permissions";
import { countryLabel, visibleCountries } from "@/lib/fp-hub/queries";

export const metadata = { title: "Vet evidence" };
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const TRIGGER = { WEEKLY: "Weekly (Monday)", MANUAL: "Online search" } as const;
const STATUS = { SUBMITTED: "Searching in the background", RUNNING: "Running", COMPLETED: "Finished", FAILED: "Failed" } as const;

const CAT = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Blantyre", weekday: "long", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default async function DiscoveryPage({ searchParams }: { searchParams: Promise<{ country?: string }> }) {
  const actor = await requireFpPage("workspace.view");
  const sp = await searchParams;

  const countries = await visibleCountries(actor.scope);
  const countryId = sp.country && countries.some((c) => c.id === sp.country) ? sp.country : sp.country === "global" ? "global" : "";
  const where =
    countryId === "global" ? { countryId: null } : countryId ? { countryId } : actor.scope.allCountries ? {} : { OR: [countryFilter(actor.scope), { countryId: null }] };
  const searched = await prisma.fpAssistantVisit.findUnique({ where: { id: "search" } });
  const [pending, runs, counts, uploads] = await Promise.all([
    prisma.fpCandidate.findMany({ where: { status: "PENDING", ...where }, orderBy: { createdAt: "desc" }, take: 300, include: { country: true } }),
    prisma.fpDiscoveryRun.findMany({ orderBy: { startedAt: "desc" }, take: 6 }),
    prisma.fpCandidate.groupBy({ by: ["status"], _count: true }),
    prisma.fpSourceDocument.findMany({
      where: { vettedAt: null, deletedAt: null, ...where },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { id: true, ref: true, title: true, publisher: true, publicationYear: true, confidential: true, textStatus: true, createdAt: true, country: true, uploadedBy: { select: { user: { select: { name: true } } } } },
    }),
  ]);
  const count = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  const canDecide = can(actor.role, "evidence.vet");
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
        title="Vet evidence"
        description={
          <>
            Every Monday the scheduled task in the Claude app searches the web in depth for new evidence on family planning financing, for each named country and globally.
            What it finds, and what your team uploads, waits here until an administrator vets it. Only vetted evidence is used for summaries and{" "}
            <Link href={`${FP_BASE_PATH}/insights`} className="text-brand-teal hover:underline">
              insights
            </Link>
            . Rejected documents aren&rsquo;t suggested again.
          </>
        }
      />

      <Panel title="Online search">
        <p className="text-sm text-brand-muted">What the Monday search finds appears below.{canDecide && <> To see the next run, or search sooner, open <Link href={`${FP_BASE_PATH}/scheduled`} className="text-brand-teal hover:underline">Scheduled</Link>.</>}</p>
        <div className="mt-3 text-xs text-brand-muted space-y-1">
          <p>{searched ? <>Last search: <strong className="text-brand-navy">{CAT.format(searched.seenAt)} Central Africa time</strong></> : "The task hasn't searched yet."}</p>
          {runs.length > 0 && (
            <ul className="space-y-0.5">
              {runs.map((r) => {
                const tasks = r.tasks as unknown as DiscoveryTask[];
                const failed = tasks.filter((t) => t.status === "FAILED").length;
                return (
                  <li key={r.id}>
                    {fmtDate(r.startedAt, true)} · {tasks[0]?.key.startsWith("file:") ? "Added list" : TRIGGER[r.trigger]} · {STATUS[r.status]}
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

      {uploads.length > 0 && (
        <Panel title={`Uploaded or added by your team (${uploads.length} waiting)`}>
          <VetUploads
            base={FP_BASE_PATH}
            canDecide={canDecide}
            items={uploads.map((d) => ({
              id: d.id,
              ref: d.ref,
              title: d.title,
              detail: [d.publisher, d.publicationYear, d.country ? countryLabel(d.country) : "Global", `added ${fmtDate(d.createdAt)} by ${d.uploadedBy.user.name}`].filter(Boolean).join(" · "),
              confidential: d.confidential,
              readable: d.textStatus === "OK" || d.textStatus === "PARTIAL",
            }))}
          />
        </Panel>
      )}

      <Panel title={`Found online (${count("PENDING")} waiting)`}>
        <div className="mb-4 flex flex-wrap gap-2">
          {tab("", "All")}
          {countries.filter((c) => c.name).map((c) => tab(c.id, countryLabel(c)))}
          {tab("global", "Global")}
        </div>
        {!canDecide && <p className="mb-3 text-xs text-brand-muted">Only administrators can vet evidence.</p>}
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
