import { notFound } from "next/navigation";
import type { SourceDoc } from "@/components/fp-hub/InsightSources";
import SnapshotReview from "@/components/fp-hub/SnapshotReview";
import SnapshotView from "@/components/fp-hub/SnapshotView";
import { PageHeader, Panel, fmtDate } from "@/components/fp-hub/ui";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH } from "@/lib/fp-hub/constants";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { can } from "@/lib/fp-hub/permissions";
import { SNAPSHOT_LEVELS, type SnapshotContent } from "@/lib/fp-hub/snapshot";
import { canSeeSnapshot } from "@/lib/fp-hub/snapshot-access";

export const metadata = { title: "Insight" };
export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { DRAFT: "Draft", PUBLISHED: "Published", REJECTED: "Rejected", SUPERSEDED: "Replaced by a newer insight" };

export default async function SnapshotPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireFpPage("workspace.view");
  const s = await prisma.fpSnapshot.findUnique({ where: { id: (await params).id } });
  if (!s || !(await canSeeSnapshot(actor, s))) notFound();
  const [docs, live] = await Promise.all([
    prisma.fpSourceDocument.findMany({ where: { ref: { in: s.docRefs }, deletedAt: null }, select: { id: true, ref: true, title: true, publisher: true, publicationYear: true } }),
    s.status === "DRAFT" ? prisma.fpSnapshot.findFirst({ where: { level: s.level, area: s.area, status: "PUBLISHED" }, select: { ref: true } }) : null,
  ]);
  const map: Record<string, SourceDoc> = Object.fromEntries(docs.map((d) => [d.ref, { ref: d.ref, title: d.title, publisher: d.publisher, year: d.publicationYear, href: `${FP_BASE_PATH}/documents/${d.id}` }]));
  const content = s.content as unknown as SnapshotContent;
  return (
    <div className="space-y-6">
      <PageHeader
        title={s.title}
        back={{ href: `${FP_BASE_PATH}/insights`, label: "Insights" }}
        description={[STATUS[s.status], s.ref, SNAPSHOT_LEVELS[s.level], s.area, `evidence as of ${fmtDate(s.evidenceAt)}`, ...(s.edited ? ["edited"] : []), ...(live ? [`replaces ${live.ref} when published`] : [])].join(" · ")}
      />
      <Panel>
        <SnapshotReview key={s.updatedAt.toISOString()} id={s.id} status={s.status} title={s.title} updatedAt={s.updatedAt.toISOString()} content={content} warnings={s.warnings} canDecide={can(actor.role, "evidence.vet")}>
          <SnapshotView content={content} docs={map} />
        </SnapshotReview>
      </Panel>
    </div>
  );
}
