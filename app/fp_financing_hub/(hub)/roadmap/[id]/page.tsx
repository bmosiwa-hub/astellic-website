import Link from "next/link";
import { notFound } from "next/navigation";
import ActionForm from "@/components/fp-hub/ActionForm";
import EvidenceLinks from "@/components/fp-hub/EvidenceLinks";
import { Flash, Notice, PageHeader, Panel, Pill, fmtDate, inputCls, textareaCls } from "@/components/fp-hub/ui";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH, MATURITY } from "@/lib/fp-hub/constants";
import { linksFor } from "@/lib/fp-hub/link-queries";
import { can } from "@/lib/fp-hub/permissions";
import { countryLabel } from "@/lib/fp-hub/queries";
import { ASSESSMENT_STATUS, profile, readinessProblems, scoreOf, unsupported, type Maturity } from "@/lib/fp-hub/roadmap";
import { moveAssessment, saveScore, saveWeighting } from "@/lib/fp-hub/roadmap-actions";

export const metadata = { title: "Roadmap assessment" };

const ACTION_LABEL: Record<string, string> = { CREATE: "Created", EDIT: "Edited", SUBMIT: "Sent for review", RETURN: "Returned to draft", FINALISE: "Finalised", REOPEN: "Reopened" };
const ratingLabel = (r: string | null) => MATURITY.find((m) => m.key === r)?.label ?? "Not yet rated";

function Text({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <p className="text-sm">
      <span className="font-semibold text-brand-navy">{label}:</span> <span className="whitespace-pre-line">{value}</span>
    </p>
  );
}

export default async function AssessmentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const a = await prisma.fpRoadmapAssessment.findUnique({
    where: { id },
    include: {
      country: true,
      roadmapDocument: { select: { id: true, ref: true, title: true } },
      scores: { include: { criterion: true, assessor: { select: { user: { select: { name: true } } } } }, orderBy: { criterion: { sortOrder: "asc" } } },
    },
  });
  if (!a) notFound();
  const actor = await requireFpPage("workspace.view", a.countryId);
  const links = await linksFor("ROADMAP_SCORE", a.scores.map((s) => s.id));
  const history = await prisma.fpValidationEvent.findMany({
    where: { OR: [{ entityType: "FpRoadmapAssessment", entityId: id }, { entityType: "FpRoadmapScore", entityId: { in: a.scores.map((s) => s.id) } }] },
    orderBy: { createdAt: "asc" },
    include: { actor: { select: { user: { select: { name: true } } } } },
  });
  const codeOf = Object.fromEntries(a.scores.map((s) => [s.id, s.criterion.code]));

  const draft = a.status === "DRAFT";
  const canEdit = draft && can(actor.role, "data.edit");
  const canReview = can(actor.role, "data.review");
  const rows = a.scores.map((s) => ({ code: s.criterion.code, title: s.criterion.title, rating: s.rating as Maturity | null, justification: s.justification, evidenceCount: links.filter((l) => l.entityId === s.id).length }));
  const weights = (a.weights ?? {}) as Record<string, number>;
  const plain = profile(rows, { enabled: false });
  const weighted = a.weightingEnabled ? profile(rows, { enabled: true, rationale: a.weightingRationale, weights }) : null;
  const problems = readinessProblems(rows);
  const weak = unsupported(rows);

  const moveForm = (move: string, label: string, reason?: string, tone = "bg-brand-navy") => (
    <ActionForm key={move} action={moveAssessment} submit={label} submitClass={`h-9 px-4 rounded text-white text-sm font-semibold disabled:opacity-50 ${tone}`} className="space-y-1">
      <input type="hidden" name="assessmentId" value={a.id} />
      <input type="hidden" name="move" value={move} />
      {reason && <textarea name="reason" required rows={2} maxLength={2000} placeholder={reason} className={`${textareaCls} w-72`} />}
    </ActionForm>
  );

  return (
    <div className="space-y-6 max-w-5xl">
      <PageHeader
        title={a.title}
        description={
          <>
            {countryLabel(a.country)} ·{" "}
            {a.roadmapDocument ? (
              <Link href={`${FP_BASE_PATH}/documents/${a.roadmapDocument.id}`} className="underline">
                {a.roadmapDocument.ref} · {a.roadmapDocument.title}
              </Link>
            ) : (
              "Roadmap document not linked"
            )}
          </>
        }
        back={{ href: `${FP_BASE_PATH}/roadmap`, label: "Roadmap assessments" }}
        actions={<Pill tone={ASSESSMENT_STATUS[a.status].tone}>{ASSESSMENT_STATUS[a.status].label}</Pill>}
      />
      <Flash ok={sp.ok} err={sp.err} />

      <Panel title="Maturity profile">
        <div className="flex flex-wrap gap-8 mb-4">
          <div>
            <p className="text-xs uppercase tracking-wider text-brand-muted">Average (unweighted)</p>
            <p className="text-2xl font-semibold tabular-nums text-brand-navy">{plain.mean !== null ? `${plain.mean} / 4` : "Not calculable"}</p>
          </div>
          {weighted && (
            <div>
              <p className="text-xs uppercase tracking-wider text-brand-muted">Average (weighted)</p>
              <p className="text-2xl font-semibold tabular-nums text-brand-navy">{weighted.mean !== null ? `${weighted.mean} / 4` : "Not calculable"}</p>
            </div>
          )}
          <div className="text-sm text-gray-700 self-end">
            {plain.scored} rated · {plain.notEvidenced} not evidenced · {plain.notAssessed} not yet assessed
          </div>
        </div>
        {plain.caveats.length > 0 && <p className="text-xs text-gray-700 mb-3">{plain.caveats.join(" ")}</p>}
        <ul className="space-y-1.5">
          {rows.map((r) => {
            const v = scoreOf(r.rating);
            return (
              <li key={r.code} className="grid grid-cols-[3rem_1fr_9rem] items-center gap-3 text-sm">
                <a href={`#${r.code}`} className="font-semibold text-brand-navy hover:underline">
                  {r.code}
                </a>
                <div className="h-3 rounded bg-gray-100 overflow-hidden" role="img" aria-label={`${r.code}: ${ratingLabel(r.rating)}`}>
                  {v !== null && v > 0 && <div className="h-full bg-brand-teal" style={{ width: `${(v / 4) * 100}%` }} />}
                  {r.rating === "NOT_EVIDENCED" && <div className="h-full w-full bg-[repeating-linear-gradient(45deg,#e5e7eb,#e5e7eb_4px,#f9fafb_4px,#f9fafb_8px)]" />}
                </div>
                <span className={`text-xs ${r.rating ? "text-gray-700" : "text-brand-muted italic"}`}>{ratingLabel(r.rating)}</span>
              </li>
            );
          })}
        </ul>
        <p className="text-[11px] text-brand-muted mt-3">Hatched bars are “Not evidenced”: the evidence doesn't allow a rating. That isn't the same as a score of 0.</p>
        {weak.length > 0 && (
          <div className="mt-3">
            <Notice tone="warn">Rated without linked evidence: {weak.join(", ")}. Link the evidence behind each rating before review.</Notice>
          </div>
        )}
      </Panel>

      <Panel title="Review">
        {draft && problems.length > 0 && <p className="text-sm text-amber-900 mb-3">Before sending for review: {problems.join(" ")}</p>}
        <div className="flex flex-wrap gap-4 items-start">
          {draft && can(actor.role, "data.edit") && moveForm("SUBMIT", "Send for review")}
          {a.status === "IN_REVIEW" && canReview && moveForm("FINALISE", "Finalise", undefined, "bg-green-700")}
          {a.status === "IN_REVIEW" && canReview && moveForm("RETURN", "Return to draft", "What needs changing?")}
          {a.status === "FINAL" && canReview && moveForm("REOPEN", "Reopen", "Why reopen a final assessment?")}
        </div>
        <p className="text-xs text-brand-muted mt-3">
          Scores can be changed only while the assessment is a draft. Finalising needs a reviewer who didn&rsquo;t score or edit it. A final assessment is locked until reopened.
        </p>
      </Panel>

      {a.scores.map((s) => {
        const own = links.filter((l) => l.entityId === s.id);
        return (
          <section key={s.id} id={s.criterion.code} className="scroll-mt-6">
            <Panel title={`${s.criterion.code} · ${s.criterion.title}`} actions={<span className="text-xs text-gray-700">{ratingLabel(s.rating)}</span>}>
              <p className="text-xs text-brand-muted mb-3">{s.criterion.guidance}</p>
              {canEdit ? (
                <ActionForm action={saveScore} submit={`Save ${s.criterion.code}`} className="grid gap-3 sm:grid-cols-2">
                  <input type="hidden" name="scoreId" value={s.id} />
                  <input type="hidden" name="seenAt" value={s.updatedAt.toISOString()} />
                  <label>
                    <span className="block text-xs font-semibold text-brand-navy mb-1">Rating</span>
                    <select name="rating" defaultValue={s.rating ?? ""} className={inputCls}>
                      <option value="">Not yet rated</option>
                      {MATURITY.map((m) => (
                        <option key={m.key} value={m.key}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div />
                  {(
                    [
                      ["justification", "Justification (against the roadmap text)"],
                      ["weakness", "Main weakness"],
                      ["implication", "Implication for FP financing"],
                      ["improvement", "What would improve it"],
                    ] as const
                  ).map(([k, label]) => (
                    <label key={k}>
                      <span className="block text-xs font-semibold text-brand-navy mb-1">{label}</span>
                      <textarea name={k} defaultValue={s[k] ?? ""} rows={3} maxLength={4000} className={textareaCls} />
                    </label>
                  ))}
                </ActionForm>
              ) : (
                <div className="space-y-1.5">
                  <Text label="Justification" value={s.justification} />
                  <Text label="Main weakness" value={s.weakness} />
                  <Text label="Implication" value={s.implication} />
                  <Text label="What would improve it" value={s.improvement} />
                  {!s.justification && <p className="text-sm text-brand-muted italic">Not yet assessed.</p>}
                </div>
              )}
              {s.assessor && (
                <p className="text-[11px] text-brand-muted mt-2">
                  Last scored by {s.assessor.user.name}, {fmtDate(s.assessedAt)}
                </p>
              )}
              <div className="mt-4 border-t border-gray-100 pt-3">
                <p className="text-xs font-semibold text-brand-navy mb-1.5">Evidence</p>
                <EvidenceLinks entityType="ROADMAP_SCORE" entityId={s.id} links={own} canEdit={canEdit} />
              </div>
            </Panel>
          </section>
        );
      })}

      <section id="weighting" className="scroll-mt-6">
        <Panel title="Weighting (optional)">
          {canEdit ? (
            <ActionForm action={saveWeighting} submit="Save weighting" className="space-y-3">
              <input type="hidden" name="assessmentId" value={a.id} />
              <label className="flex items-center gap-2 text-sm font-semibold text-brand-navy">
                <input type="checkbox" name="weightingEnabled" defaultChecked={a.weightingEnabled} />
                Use weighted scoring
              </label>
              <label className="block">
                <span className="block text-xs font-semibold text-brand-navy mb-1">Rationale (required when weighting is on)</span>
                <textarea name="weightingRationale" defaultValue={a.weightingRationale ?? ""} rows={2} maxLength={4000} className={textareaCls} />
              </label>
              <div className="grid gap-2 grid-cols-2 sm:grid-cols-5">
                {a.scores.map((s) => (
                  <label key={s.id}>
                    <span className="block text-[11px] font-semibold text-brand-navy">{s.criterion.code}</span>
                    <input name={`w_${s.criterion.code}`} defaultValue={String(weights[s.criterion.code] ?? s.criterion.defaultWeight)} inputMode="decimal" className={inputCls} />
                  </label>
                ))}
              </div>
              <p className="text-[11px] text-brand-muted">The unweighted average is always shown alongside the weighted one.</p>
            </ActionForm>
          ) : a.weightingEnabled ? (
            <div className="text-sm space-y-1">
              <p>
                <span className="font-semibold text-brand-navy">Rationale:</span> {a.weightingRationale}
              </p>
              <p className="text-xs text-gray-700">
                {Object.entries(weights)
                  .map(([k, v]) => `${k} × ${v}`)
                  .join(" · ")}
              </p>
            </div>
          ) : (
            <p className="text-sm text-brand-muted">Not weighted: every criterion counts equally.</p>
          )}
        </Panel>
      </section>

      <Panel title="History">
        <p className="text-xs text-brand-muted mb-3">This history can&rsquo;t be edited or deleted.</p>
        <ol className="space-y-2">
          {history.map((h) => (
            <li key={h.id} className="text-sm border-l-2 border-gray-200 pl-3">
              <span className="font-semibold text-brand-navy">{h.entityType === "FpRoadmapScore" ? `${codeOf[h.entityId]} scored` : (ACTION_LABEL[h.action] ?? h.action)}</span> by {h.actor.user.name} · {fmtDate(h.createdAt, true)}
              {h.entityType === "FpRoadmapScore" && <span className="text-brand-muted"> → {ratingLabel((h.after as { rating?: string } | null)?.rating ?? null)}</span>}
              {h.reason && <p className="text-xs text-gray-700">“{h.reason}”</p>}
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}
