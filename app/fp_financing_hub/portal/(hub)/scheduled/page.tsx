import Link from "next/link";
import { PageHeader, Panel } from "@/components/fp-hub/ui";
import { assistantWork } from "@/lib/fp-hub/assistant";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH } from "@/lib/fp-hub/constants";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { SCHEDULE, isQuiet, nextRun, type ScheduledTask } from "@/lib/fp-hub/schedule";

export const metadata = { title: "Scheduled" };
export const dynamic = "force-dynamic";

const CAT = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Blantyre", weekday: "long", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

function Times({ task, seenAt, now }: { task: ScheduledTask; seenAt: Date | null; now: Date }) {
  const rows = [
    ["Set to run", SCHEDULE[task].when],
    ["Next run", CAT.format(nextRun(task, now))],
    ["Last run", seenAt ? CAT.format(seenAt) : "Not yet"],
  ];
  return (
    <>
      <dl className="mt-4 grid grid-cols-[6rem_1fr] gap-x-4 gap-y-1.5 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-brand-muted">{k}</dt>
            <dd className="font-semibold text-brand-navy">{v}</dd>
          </div>
        ))}
      </dl>
      {seenAt && isQuiet(task, seenAt, now) && <p className="mt-3 text-sm text-amber-800">This task has missed its last run. Check that the computer is on and the Claude app is open.</p>}
    </>
  );
}

export default async function ScheduledPage() {
  await requireFpPage("evidence.vet");
  const now = new Date();
  const [work, visits, found, summaries, insights] = await Promise.all([
    assistantWork(),
    prisma.fpAssistantVisit.findMany(),
    prisma.fpCandidate.count({ where: { status: "PENDING" } }),
    prisma.fpInsight.count({ where: { status: "DRAFT" } }),
    prisma.fpSnapshot.count({ where: { status: "DRAFT" } }),
  ]);
  const seen = (id: string) => visits.find((v) => v.id === id)?.seenAt ?? null;
  const link = (path: string, label: string) => (
    <Link href={`${FP_BASE_PATH}${path}`} className="font-semibold text-brand-teal hover:underline">
      {label}
    </Link>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Scheduled" description="What Claude does for the hub, and when. Everything it adds waits for you to vet or publish. Times are Central Africa time." />

      <Panel title="Search for new evidence">
        <p className="text-sm text-brand-muted">Searches the web for new evidence on family planning financing, for each named country and globally.</p>
        <Times task="search" seenAt={seen("search")} now={now} />
        <p className="mt-4 border-t border-gray-100 pt-3 text-sm">
          {found} found online, waiting for you: {link("/discovery", "Vet evidence")}
        </p>
      </Panel>

      <Panel title="Write summaries and insights">
        <p className="text-sm text-brand-muted">Reads newly vetted evidence and writes draft summaries and insights.</p>
        <Times task="drafts" seenAt={seen("evidence")} now={now} />
        <h3 className="mt-5 text-sm font-semibold text-brand-navy">To do at the next run</h3>
        {work.length === 0 ? (
          <p className="mt-1 text-sm text-brand-muted">Nothing: all vetted evidence has been read.</p>
        ) : (
          <ul className="mt-1 space-y-1 text-sm">
            {work.map((w) => (
              <li key={w.item}>
                {w.kind === "insight" ? "Insight" : "Evidence summaries"}: {w.place}
                {w.held && <span className="block text-xs text-amber-800">{w.held}</span>}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 border-t border-gray-100 pt-3 text-sm">
          Drafts waiting for you: {summaries} in {link("/summaries", "Evidence summaries")}, {insights} in {link("/insights", "Insights")}
        </p>
      </Panel>

      <Panel title="To run one now">
        <p className="text-sm text-brand-muted">
          These run in the Claude app on your computer, so the hub can&rsquo;t start them itself. In your Claude chat for this project, type <strong className="text-brand-navy">run the search now</strong> or{" "}
          <strong className="text-brand-navy">run the summaries now</strong>. For scheduled runs, keep the computer on and the Claude app open. To change the times, ask in the same chat.
        </p>
      </Panel>
    </div>
  );
}
