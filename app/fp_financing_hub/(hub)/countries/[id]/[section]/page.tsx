import { notFound } from "next/navigation";
import { Flash, Notice, PageHeader, Panel, SectionStatus, SECTION_STATUS_LABEL, btnPrimary, fmtDate, inputCls, textareaCls } from "@/components/fp-hub/ui";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH, FRAMEWORK, WORKSPACE_SECTIONS } from "@/lib/fp-hub/constants";
import { can } from "@/lib/fp-hub/permissions";
import { countryLabel } from "@/lib/fp-hub/queries";
import { saveSection } from "@/lib/fp-hub/workspace-actions";

export default async function SectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; section: string }>;
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const { id, section } = await params;
  const sp = await searchParams;
  const actor = await requireFpPage("workspace.view", id);
  const def = WORKSPACE_SECTIONS.find((s) => s.key === section);
  const country = await prisma.fpCountry.findUnique({ where: { id } });
  if (!def || !country) notFound();
  const row = await prisma.fpWorkspaceSection.findUnique({ where: { countryId_sectionKey: { countryId: id, sectionKey: section } } });
  const editor = row?.updatedById
    ? await prisma.fpMember.findUnique({ where: { id: row.updatedById }, select: { user: { select: { name: true } } } })
    : null;
  const canEdit = can(actor.role, "data.edit");
  const canReview = can(actor.role, "data.review");
  const locked = row?.status === "REVIEWED" && !canReview;
  const idx = WORKSPACE_SECTIONS.findIndex((s) => s.key === section);

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title={`${idx + 1}. ${def.title}`}
        description={
          <>
            {countryLabel(country)} · {FRAMEWORK.find((f) => f.key === def.framework)?.title ?? "Cross-cutting"}
          </>
        }
        back={{ href: `${FP_BASE_PATH}/countries/${id}`, label: countryLabel(country) }}
        actions={<SectionStatus status={row?.status ?? "NOT_STARTED"} />}
      />
      <Flash ok={sp.ok} err={sp.err} />

      <Notice tone="info">
        Write analysis here; keep figures out of free text unless cited. Cite evidence as <code>[EV-0012]</code> and financing records as <code>[FIN-0034]</code>; the
        report generator links each citation to its source document and page. Separate reported facts from your interpretation.
      </Notice>

      <Panel title="Narrative">
        {canEdit && !locked ? (
          <form action={saveSection} className="space-y-4">
            <input type="hidden" name="countryId" value={id} />
            <input type="hidden" name="sectionKey" value={section} />
            <textarea
              name="narrative"
              defaultValue={row?.narrative ?? ""}
              rows={18}
              className={`${textareaCls} font-[inherit] leading-relaxed`}
              aria-label="Section narrative"
              placeholder="Not yet drafted."
            />
            <div className="flex flex-wrap items-end gap-3">
              <label className="block">
                <span className="block text-xs font-semibold text-brand-navy mb-1">Status</span>
                <select name="status" defaultValue={!row || row.status === "NOT_STARTED" ? "IN_PROGRESS" : row.status} className={`${inputCls} w-52`}>
                  {Object.entries(SECTION_STATUS_LABEL)
                    .filter(([k]) => k !== "REVIEWED" || canReview || row?.status === "REVIEWED")
                    .map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                </select>
              </label>
              <button className={btnPrimary}>Save section</button>
            </div>
          </form>
        ) : (
          <>
            {locked && <p className="text-xs text-brand-muted mb-3">Reviewed. A reviewer must reopen this section before it can be edited.</p>}
            {row?.narrative ? (
              <div className="whitespace-pre-wrap text-sm leading-relaxed text-gray-800">{row.narrative}</div>
            ) : (
              <p className="text-sm text-brand-muted italic">Not yet drafted.</p>
            )}
          </>
        )}
        {row && row.status !== "NOT_STARTED" && (
          <p className="text-[11px] text-brand-muted mt-4">
            Last saved {fmtDate(row.updatedAt, true)}
            {editor ? ` by ${editor.user.name}` : ""}
          </p>
        )}
      </Panel>
    </div>
  );
}
