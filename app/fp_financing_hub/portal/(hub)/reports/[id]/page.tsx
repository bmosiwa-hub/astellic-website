import { notFound } from "next/navigation";
import ActionForm from "@/components/fp-hub/ActionForm";
import CitedText from "@/components/fp-hub/CitedText";
import { Flash, PageHeader, Panel, Pill, btnSecondary, fmtDate, textareaCls } from "@/components/fp-hub/ui";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { can, canAccessCountry } from "@/lib/fp-hub/permissions";
import { countryLabel } from "@/lib/fp-hub/queries";
import { moveReport, refreshReport, saveSection } from "@/lib/fp-hub/report-actions";
import { blocks, reportFlags, REPORT_STATUS, REPORT_TYPES, type Citation, type ReportSection, type ReportStatus, type ReportTable } from "@/lib/fp-hub/report-model";
import { FP_BASE_PATH } from "@/lib/fp-hub/constants";

export const metadata = { title: "Report" };

const ACTION_LABEL: Record<string, string> = { CREATE: "Created", EDIT: "Edited", REFRESH: "Data refreshed", SUBMIT: "Sent for review", RETURN: "Returned to draft", FINALISE: "Finalised", REOPEN: "Reopened" };

function DataTable({ t, numbers }: { t: ReportTable; numbers: Map<string, number> }) {
  return (
    <figure className="overflow-x-auto">
      <figcaption className="text-xs font-semibold text-brand-navy mb-1">{t.caption}</figcaption>
      <table className="min-w-full text-xs border border-gray-200">
        <thead className="bg-brand-light">
          <tr>
            {t.head.map((h) => (
              <th key={h} className="px-2 py-1.5 text-left font-semibold text-brand-navy border-b border-gray-200">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {t.rows.map((row, i) => (
            <tr key={i} className="align-top border-b border-gray-100">
              {row.map((c, j) => (
                <td key={j} className="px-2 py-1.5">
                  <CitedText text={c} numbers={numbers} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

export default async function ReportPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const r = await prisma.fpReport.findUnique({ where: { id }, include: { country: true } });
  if (!r) notFound();
  const actor = await requireFpPage("workspace.view");
  const covered = r.countryId ? [r.countryId] : r.countryIds;
  if (!covered.every((c) => canAccessCountry(actor.scope, c))) notFound();
  const countries = r.countryId ? [] : await prisma.fpCountry.findMany({ where: { id: { in: r.countryIds } }, orderBy: { sortOrder: "asc" } });

  const sections = r.sections as unknown as ReportSection[];
  const citations = r.citations as unknown as Citation[];
  const numbers = new Map(citations.map((c) => [c.ref, c.n]));
  const flags = reportFlags(sections, new Map(citations.map((c) => [c.ref, c.status === "not found" ? null : c])));
  const blocking = flags.filter((f) => f.level === "block");
  const status = r.status as ReportStatus;
  const editable = status === "DRAFT" && can(actor.role, "report.generate");
  const canReview = can(actor.role, "data.review");
  const history = await prisma.fpValidationEvent.findMany({ where: { entityType: "FpReport", entityId: id }, orderBy: { createdAt: "asc" }, include: { actor: { select: { user: { select: { name: true } } } } } });
  const involved = r.createdById === actor.memberId || history.some((h) => ["CREATE", "EDIT", "REFRESH"].includes(h.action) && h.actorId === actor.memberId);

  const move = (m: string, label: string, reason?: string, tone = "bg-brand-navy") => (
    <ActionForm key={m} action={moveReport} submit={label} submitClass={`h-9 px-4 rounded text-white text-sm font-semibold disabled:opacity-50 ${tone}`} className="space-y-1">
      <input type="hidden" name="id" value={r.id} />
      <input type="hidden" name="move" value={m} />
      {reason && <textarea name="reason" required rows={2} maxLength={2000} placeholder={reason} className={`${textareaCls} w-72`} />}
    </ActionForm>
  );

  return (
    <div className="space-y-6 max-w-5xl">
      <PageHeader
        title={r.title}
        description={`${REPORT_TYPES[r.type] ?? r.type} · ${r.country ? countryLabel(r.country) : countries.map(countryLabel).join(", ")} · version ${r.version}`}
        back={{ href: `${FP_BASE_PATH}/reports`, label: "Reports" }}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone={REPORT_STATUS[status].tone}>{REPORT_STATUS[status].label}</Pill>
            {can(actor.role, "report.export") && (
              <>
                <a href={`/api/fp-hub/report-export?id=${r.id}&format=docx`} className={btnSecondary}>
                  Word
                </a>
                <a href={`/api/fp-hub/report-export?id=${r.id}&format=pdf`} className={btnSecondary}>
                  PDF
                </a>
              </>
            )}
          </div>
        }
      />
      <Flash ok={sp.ok} err={sp.err} />

      <Panel title="Checks">
        {flags.length === 0 ? (
          <p className="text-sm text-green-800">No flags. Every citation points to validated data and every section has text.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {flags.map((f, i) => (
              <li key={i} className={f.level === "block" ? "text-red-800" : "text-amber-900"}>
                <span className="font-semibold">{f.level === "block" ? "Must fix" : "Check"}</span> ·{" "}
                <a href={`#${f.section}`} className="underline">
                  {sections.find((s) => s.key === f.section)?.heading}
                </a>
                : {f.text}
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-brand-muted mt-2">
          {status === "FINAL"
            ? "Citation statuses are frozen as they were when the report was finalised."
            : "Citation statuses are checked when a section is saved, when data is refreshed, and again on submission and finalisation. Exports of a draft carry a draft marking and these flags."}
        </p>
        {editable && (
          <ActionForm action={refreshReport} submit="Refresh data and checks" submitClass={`${btnSecondary} mt-3`} className="">
            <input type="hidden" name="id" value={r.id} />
          </ActionForm>
        )}
      </Panel>

      <Panel title="Workflow">
        <div className="flex flex-wrap gap-4 items-start">
          {status === "DRAFT" && can(actor.role, "report.generate") && move("SUBMIT", "Send for review")}
          {status === "IN_REVIEW" && canReview && !involved && move("FINALISE", "Approve as final", undefined, "bg-green-700")}
          {status === "IN_REVIEW" && canReview && move("RETURN", "Return to draft", "What needs changing?")}
          {status === "FINAL" && canReview && move("REOPEN", "Reopen as new version", "Why reopen it?")}
        </div>
        {status === "IN_REVIEW" && involved && canReview && <p className="text-xs text-brand-muted mt-2">You created or edited this report, so another reviewer must approve it.</p>}
        {blocking.length > 0 && status !== "FINAL" && <p className="text-xs text-red-800 mt-2">{blocking.length} flag(s) must be fixed before the report can be sent for review or approved.</p>}
      </Panel>

      {sections.map((s) => {
        const sf = flags.filter((f) => f.section === s.key);
        return (
          <section key={s.key} id={s.key} className="bg-white border border-gray-200 rounded-lg p-5 space-y-3 scroll-mt-4">
            <h2 className="text-lg font-semibold text-brand-navy">{s.heading}</h2>
            {sf.map((f, i) => (
              <p key={i} className={`text-xs rounded px-2 py-1 ${f.level === "block" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900"}`}>
                {f.text}
              </p>
            ))}
            {editable ? (
              <ActionForm action={saveSection} submit="Save section" className="space-y-2">
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="key" value={s.key} />
                <input type="hidden" name="seenAt" value={r.updatedAt.toISOString()} />
                {s.hint && <p className="text-xs text-brand-muted">{s.hint}</p>}
                <textarea name="body" defaultValue={s.body} rows={Math.min(24, Math.max(5, s.body.split("\n").length + 2))} maxLength={40000} className={`${textareaCls} font-[inherit]`} />
                <p className="text-[11px] text-brand-muted">Blank line = new paragraph. Start a line with “- ” for a bullet. Cite sources as [EV-00012], [FIN-00003], [REQ-00001], [REC-00002] or [DOC-00004].</p>
              </ActionForm>
            ) : s.body.trim() ? (
              <div className="space-y-2 text-sm leading-relaxed">
                {blocks(s.body).map((b, i) =>
                  b.kind === "p" ? (
                    <p key={i}>
                      <CitedText text={b.text} numbers={numbers} />
                    </p>
                  ) : (
                    <ul key={i} className="list-disc pl-5 space-y-1">
                      {b.items.map((it, j) => (
                        <li key={j}>
                          <CitedText text={it} numbers={numbers} />
                        </li>
                      ))}
                    </ul>
                  ),
                )}
              </div>
            ) : (
              <p className="text-sm italic text-brand-muted">No text.</p>
            )}
            {s.notes.length > 0 && (
              <ul className="text-xs text-gray-700 space-y-0.5 border-l-2 border-brand-teal/40 pl-3">
                {s.notes.map((n, i) => (
                  <li key={i}>
                    <CitedText text={n} numbers={numbers} />
                  </li>
                ))}
              </ul>
            )}
            {s.tables.map((t, i) => (
              <DataTable key={i} t={t} numbers={numbers} />
            ))}
          </section>
        );
      })}

      <Panel title="References and evidence annex">
        {citations.length === 0 ? (
          <p className="text-sm text-brand-muted">No sources cited yet.</p>
        ) : (
          <ol className="space-y-2 text-sm">
            {citations.map((c) => (
              <li key={c.n} id={`cite-${c.n}`} className="grid grid-cols-[2.5rem_1fr] gap-2 scroll-mt-4">
                <span className="font-semibold text-brand-navy">[{c.n}]</span>
                <span>
                  <span className="font-semibold">{c.ref}</span> {c.label}
                  {c.document && <span className="block text-xs text-brand-muted">{c.document}{c.locator ? `, ${c.locator}` : ""}</span>}
                  <span className="inline-flex gap-1 mt-0.5">
                    <Pill tone={c.validated ? "green" : "red"}>{c.status}</Pill>
                    {c.confidential && <Pill tone="amber">Confidential source</Pill>}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </Panel>

      <Panel title="History">
        <ol className="space-y-2">
          {history.map((h) => (
            <li key={h.id} className="text-sm border-l-2 border-gray-200 pl-3">
              <span className="font-semibold text-brand-navy">{ACTION_LABEL[h.action] ?? h.action}</span>
              {h.action === "EDIT" && (h.after as { section?: string } | null)?.section ? ` (${sections.find((s) => s.key === (h.after as { section: string }).section)?.heading ?? ""})` : ""} by {h.actor.user.name} · {fmtDate(h.createdAt, true)}
              {h.reason && <p className="text-xs text-gray-700">“{h.reason}”</p>}
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}
