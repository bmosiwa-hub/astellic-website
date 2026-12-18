import Link from "next/link";
import ActionForm from "@/components/fp-hub/ActionForm";
import { Flash, PageHeader, Panel, Pill, Table, inputCls } from "@/components/fp-hub/ui";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH } from "@/lib/fp-hub/constants";
import { can, countryFilter } from "@/lib/fp-hub/permissions";
import { countryLabel, visibleCountries } from "@/lib/fp-hub/queries";
import { ASSESSMENT_STATUS, profile, type Maturity } from "@/lib/fp-hub/roadmap";
import { createAssessment } from "@/lib/fp-hub/roadmap-actions";

export const metadata = { title: "Roadmap assessment" };

export default async function RoadmapListPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const actor = await requireFpPage("workspace.view");
  const sp = await searchParams;
  const [assessments, countries, docs] = await Promise.all([
    prisma.fpRoadmapAssessment.findMany({
      where: countryFilter(actor.scope),
      orderBy: [{ country: { sortOrder: "asc" } }, { createdAt: "desc" }],
      include: { country: true, roadmapDocument: { select: { id: true, ref: true, title: true } }, scores: { include: { criterion: { select: { code: true } } } } },
    }),
    visibleCountries(actor.scope),
    prisma.fpSourceDocument.findMany({
      where: { deletedAt: null, ...(actor.scope.allCountries ? {} : { OR: [{ countryId: null }, { countryId: { in: actor.scope.countryIds } }] }) },
      orderBy: [{ docType: "asc" }, { ref: "desc" }],
      take: 500,
      select: { id: true, ref: true, title: true, docType: true, country: { select: { name: true, slotLabel: true } } },
    }),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="FP2030 roadmap assessment"
        description="Rate each country's financing roadmap on ten criteria from 0 (absent) to 4 (strong or adaptive). “Not evidenced” is kept apart from “Absent” and left out of averages. Every rating needs a justification and should link the evidence behind it."
      />
      <Flash ok={sp.ok} err={sp.err} />
      <Table
        head={["Assessment", "Country", "Roadmap document", "Profile", "Status"]}
        empty={assessments.length === 0 ? <p className="px-4 py-6 text-sm text-brand-muted">No assessments yet.</p> : undefined}
      >
        {assessments.map((a) => {
          const p = profile(
            a.scores.map((s) => ({ code: s.criterion.code, rating: s.rating as Maturity | null })),
            { enabled: false },
          );
          return (
            <tr key={a.id}>
              <td className="px-4 py-2.5">
                <Link href={`${FP_BASE_PATH}/roadmap/${a.id}`} className="font-semibold text-brand-navy hover:underline">
                  {a.title}
                </Link>
              </td>
              <td className="px-4 py-2.5">{countryLabel(a.country)}</td>
              <td className="px-4 py-2.5 text-xs">{a.roadmapDocument ? `${a.roadmapDocument.ref} · ${a.roadmapDocument.title}` : <span className="text-brand-muted">Not linked</span>}</td>
              <td className="px-4 py-2.5 text-xs">
                {p.mean !== null ? <span className="font-semibold tabular-nums">{p.mean} / 4</span> : <span className="text-brand-muted">No ratings yet</span>}
                <span className="block text-brand-muted">
                  {p.scored} rated · {p.notEvidenced} not evidenced · {p.notAssessed} to do
                </span>
              </td>
              <td className="px-4 py-2.5">
                <Pill tone={ASSESSMENT_STATUS[a.status].tone}>{ASSESSMENT_STATUS[a.status].label}</Pill>
              </td>
            </tr>
          );
        })}
      </Table>

      {can(actor.role, "data.edit") && (
        <Panel title="New assessment">
          <ActionForm action={createAssessment} submit="Create assessment" className="grid gap-3 sm:grid-cols-3 items-end">
            <label>
              <span className="block text-xs font-semibold text-brand-navy mb-1">Country</span>
              <select name="countryId" required className={inputCls}>
                {countries.map((c) => (
                  <option key={c.id} value={c.id}>
                    {countryLabel(c)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="block text-xs font-semibold text-brand-navy mb-1">Title</span>
              <input name="title" required maxLength={200} placeholder="e.g. FP2030 financing roadmap (year)" className={inputCls} />
            </label>
            <label>
              <span className="block text-xs font-semibold text-brand-navy mb-1">Roadmap document (optional)</span>
              <select name="roadmapDocumentId" className={inputCls}>
                <option value="">Not yet in the library</option>
                {docs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.ref} · {d.title.slice(0, 60)} {d.country ? `(${countryLabel(d.country)})` : "(global)"}
                  </option>
                ))}
              </select>
            </label>
          </ActionForm>
        </Panel>
      )}
    </div>
  );
}
