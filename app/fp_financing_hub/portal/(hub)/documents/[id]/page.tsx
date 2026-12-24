import Link from "next/link";
import { notFound } from "next/navigation";
import DocumentForm from "@/components/fp-hub/DocumentForm";
import AiExtractPanel from "@/components/fp-hub/AiExtractPanel";
import ExtractForm from "@/components/fp-hub/ExtractForm";
import { Flash, Notice, PageHeader, Panel, Pill, btnDanger, btnSecondary, fmtDate, inputCls } from "@/components/fp-hub/ui";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { DOC_TYPE_LABELS, EXTRACT_KIND_LABELS, FP_BASE_PATH, FP_PUBLIC_PATH, STATEMENT_LABELS, VALIDATION_LABELS } from "@/lib/fp-hub/constants";
import { removeDocument, rereadText } from "@/lib/fp-hub/evidence-actions";
import { vetDocumentForm } from "@/lib/fp-hub/discovery-actions";
import { effectiveValue, pubDate, valueLine } from "@/lib/fp-hub/evidence-queries";
import { batchLabel, planBatches } from "@/lib/fp-hub/ai-check";
import { fpAiConfigured } from "@/lib/fp-hub/ai-extract";
import { deserialize } from "@/lib/fp-hub/extract";
import { formatSize } from "@/lib/fp-hub/files";
import { aiAllowed, can } from "@/lib/fp-hub/permissions";
import { countryLabel, visibleCountries } from "@/lib/fp-hub/queries";
import { fpUploadPrefix } from "@/lib/fp-hub/storage";

export const metadata = { title: "Document" };

const PER_PAGE = 15;
const STATUS_TONE = { PENDING_REVIEW: "amber", APPROVED: "green", AMENDED: "green", REJECTED: "gray", REQUIRES_VALIDATION: "red", SUPERSEDED: "gray" } as const;

function Highlight({ text, term }: { text: string; term: string }) {
  if (!term) return <>{text}</>;
  const parts = text.split(new RegExp(`(${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi"));
  return <>{parts.map((p, i) => (i % 2 ? <mark key={i} className="bg-brand-gold/40 rounded-sm">{p}</mark> : p))}</>;
}

export default async function DocumentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; err?: string; t?: string; s?: string; lt?: string; loc?: string; edit?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const doc = await prisma.fpSourceDocument.findUnique({
    where: { id },
    include: {
      country: true,
      uploadedBy: { select: { user: { select: { name: true } } } },
      extracts: { orderBy: { ref: "asc" }, include: { reviewer: { select: { user: { select: { name: true } } } } } },
    },
  });
  if (!doc || doc.deletedAt) notFound();
  const actor = await requireFpPage("workspace.view", doc.countryId);
  const countries = await visibleCountries(actor.scope);

  const term = (sp.t ?? "").trim().slice(0, 100);
  const all = deserialize(doc.extractedText);
  const matching = term ? all.filter((s) => s.text.toLowerCase().includes(term.toLowerCase())) : all;
  const start = Math.max(0, Number(sp.s) || 0);
  const shown = matching.slice(start, start + PER_PAGE);
  const q = (extra: Record<string, string | number>) => {
    const u = new URLSearchParams();
    if (term) u.set("t", term);
    for (const [k, v] of Object.entries(extra)) u.set(k, String(v));
    return `?${u.toString()}`;
  };
  const canEdit = can(actor.role, "data.edit");
  const aiGate = aiAllowed(actor, doc, fpAiConfigured());
  const batches = planBatches(all).map(batchLabel);

  return (
    <div className="space-y-6 max-w-6xl">
      <PageHeader
        title={doc.title}
        description={
          <>
            <span className="font-mono">{doc.ref}</span> · {DOC_TYPE_LABELS[doc.docType]} · {doc.country ? countryLabel(doc.country) : "Cross-country / global"}
          </>
        }
        back={{ href: `${FP_BASE_PATH}/documents`, label: "Evidence library" }}
        actions={
          <>
            {doc.storagePath && (
              <a href={`/api/fp-hub/file?id=${doc.id}`} target="_blank" rel="noopener" className={btnSecondary}>
                Open original
              </a>
            )}
            {doc.sourceUrl && (
              <a href={doc.sourceUrl} target="_blank" rel="noopener noreferrer" className={btnSecondary}>
                Web source ↗
              </a>
            )}
          </>
        }
      />
      <Flash ok={sp.ok} err={sp.err} />

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel title="Details" className="lg:col-span-1">
          <dl className="text-sm space-y-2.5">
            {[
              ["Publisher", doc.publisher],
              ["Published", pubDate(doc)],
              ["Financial / reporting period", doc.reportingPeriod],
              ["Themes", doc.themes.join(", ")],
              ["File", doc.fileName ? `${doc.fileName} (${formatSize(doc.sizeBytes)})` : "No file (web link)"],
              ["SHA-256", doc.sha256 ? `${doc.sha256.slice(0, 16)}…` : null],
              ["Added", `${fmtDate(doc.createdAt)} by ${doc.uploadedBy.user.name}`],
              ["Confidential", doc.confidential ? "Yes" : "No"],
              ["AI processing", doc.aiProcessingAllowed ? `Authorised: ${doc.aiConsentNote ?? ""}` : "Not authorised"],
              ["Notes", doc.notes],
            ].map(([k, v]) => (
              <div key={k as string}>
                <dt className="text-[11px] uppercase tracking-wider text-brand-muted">{k}</dt>
                <dd className="text-brand-navy break-words">{v || <span className="text-brand-muted">Not recorded</span>}</dd>
              </div>
            ))}
          </dl>
          {can(actor.role, "evidence.upload") && (
            <details className="mt-5" open={sp.edit === "1"}>
              <summary className="cursor-pointer text-sm font-semibold text-brand-teal">Edit details</summary>
              <div className="mt-4">
                <DocumentForm
                  countries={countries.map((c) => ({ id: c.id, label: countryLabel(c) }))}
                  uploadPrefix={fpUploadPrefix()}
                  canAuthoriseAi={can(actor.role, "ai.authorise")}
                  initial={{
                    id: doc.id,
                    countryId: doc.countryId,
                    title: doc.title,
                    publisher: doc.publisher,
                    publicationDate: doc.publicationDate ? doc.publicationDate.toISOString().slice(0, 10) : "",
                    publicationYear: doc.publicationYear,
                    reportingPeriod: doc.reportingPeriod,
                    docType: doc.docType,
                    themes: doc.themes,
                    sourceUrl: doc.sourceUrl,
                    notes: doc.notes,
                    confidential: doc.confidential,
                    aiProcessingAllowed: doc.aiProcessingAllowed,
                    aiConsentNote: doc.aiConsentNote,
                  }}
                />
              </div>
            </details>
          )}
          <div className="mt-4 border-t border-gray-100 pt-3 text-xs">
            {doc.confidential ? (
              <p className="text-brand-muted">Confidential: never analysed for insights and never public.</p>
            ) : doc.vettedAt ? (
              <p className="text-brand-muted">
                Vetted {fmtDate(doc.vettedAt)}: used in analysis and listed as a{" "}
                <a href={`${FP_PUBLIC_PATH}/sources/${doc.ref}`} className="text-brand-teal hover:underline">
                  public source
                </a>
                .
              </p>
            ) : (
              <p className="text-brand-muted">Not vetted yet: not analysed and not public.</p>
            )}
            {!doc.confidential && can(actor.role, "evidence.vet") && (
              <form action={vetDocumentForm} className="mt-1">
                <input type="hidden" name="id" value={doc.id} />
                <input type="hidden" name="on" value={doc.vettedAt ? "0" : "1"} />
                <button className="font-semibold text-brand-teal hover:underline">{doc.vettedAt ? "Withdraw from analysis" : "Approve for analysis"}</button>
              </form>
            )}
          </div>
          {can(actor.role, "country.manage") && doc.extracts.length === 0 && (
            <form action={removeDocument} className="mt-4">
              <input type="hidden" name="id" value={doc.id} />
              <button className={`${btnDanger} h-8 px-3 text-xs`}>Remove from library</button>
            </form>
          )}
        </Panel>

        <Panel
          title={`Document text${all.length ? ` · ${all.length} ${all[0]?.locatorType === "PAGE" ? "pages" : "parts"}` : ""}`}
          className="lg:col-span-2"
          actions={
            (doc.storagePath || doc.sourceUrl) && can(actor.role, "evidence.upload") ? (
              <form action={rereadText}>
                <input type="hidden" name="id" value={doc.id} />
                <button className="text-xs font-semibold text-brand-teal hover:underline">{doc.storagePath ? "Re-read text" : "Read text from link"}</button>
              </form>
            ) : undefined
          }
        >
          {doc.textWarnings.length > 0 && (
            <div className="mb-4 space-y-2">
              {doc.textWarnings.map((w) => (
                <Notice key={w} tone={doc.textStatus === "OK" ? "info" : "warn"}>
                  {w}
                </Notice>
              ))}
            </div>
          )}
          {all.length === 0 ? (
            <p className="text-sm text-brand-muted">{doc.storagePath ? "No text could be read from this file. Use the original." : "Web link: no stored text."}</p>
          ) : (
            <>
              <form method="get" className="flex gap-2 mb-4">
                <input name="t" defaultValue={term} placeholder="Find in this document" className={inputCls} />
                <button className={btnSecondary}>Find</button>
                {term && (
                  <Link href="?" className={btnSecondary}>
                    Clear
                  </Link>
                )}
              </form>
              {term && <p className="text-xs text-brand-muted mb-3">“{term}” appears in {matching.length} of {all.length} parts.</p>}
              <div className="space-y-3">
                {shown.map((s) => (
                  <details key={s.locator} className="border border-gray-100 rounded" open={!!term || shown.length <= 3}>
                    <summary className="flex items-center justify-between gap-3 px-3 py-2 cursor-pointer bg-gray-50 text-sm">
                      <span className="font-semibold text-brand-navy">{s.locator}</span>
                      {canEdit && (
                        <Link href={q({ lt: s.locatorType, loc: s.locator }) + "#add"} className="text-xs font-semibold text-brand-teal hover:underline">
                          Cite this location
                        </Link>
                      )}
                    </summary>
                    <pre className="px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap font-[inherit] text-gray-800 max-h-[28rem] overflow-y-auto">
                      {s.text ? <Highlight text={s.text} term={term} /> : <span className="text-brand-muted italic">No text on this part.</span>}
                    </pre>
                  </details>
                ))}
              </div>
              {matching.length > PER_PAGE && (
                <div className="flex items-center justify-between mt-4 text-sm">
                  {start > 0 ? <Link href={q({ s: Math.max(0, start - PER_PAGE) })}>← Previous</Link> : <span />}
                  <span className="text-xs text-brand-muted">
                    {start + 1}–{Math.min(start + PER_PAGE, matching.length)} of {matching.length}
                  </span>
                  {start + PER_PAGE < matching.length ? <Link href={q({ s: start + PER_PAGE })}>Next →</Link> : <span />}
                </div>
              )}
            </>
          )}
        </Panel>
      </div>

      <Panel title={`Evidence from this document (${doc.extracts.length})`}>
        <div id="evidence" className="scroll-mt-6" />
        {doc.extracts.length === 0 ? (
          <p className="text-sm text-brand-muted">No evidence recorded from this document yet.</p>
        ) : (
          <ul className="divide-y divide-gray-100 -my-2">
            {doc.extracts.map((e) => {
              const v = valueLine(effectiveValue(e));
              return (
                <li key={e.id} className="py-3 flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 max-w-3xl">
                    <p className="text-sm">
                      <Link href={`${FP_BASE_PATH}/evidence/${e.id}`} className="font-mono text-xs text-brand-muted hover:underline mr-2">
                        {e.ref}
                      </Link>
                      <span className="font-semibold text-brand-navy">{e.locator}</span> · {EXTRACT_KIND_LABELS[e.kind]} · {STATEMENT_LABELS[e.statementType]}
                    </p>
                    <p className="text-sm text-gray-800 mt-0.5">{String(effectiveValue(e).text ?? e.summary)}</p>
                    {v && <p className="text-xs text-brand-navy mt-0.5 font-semibold">{v}</p>}
                    {e.quote && <p className="text-xs text-brand-muted mt-1 italic">“{e.quote.slice(0, 300)}{e.quote.length > 300 ? "…" : ""}”</p>}
                  </div>
                  <div className="text-right">
                    <Pill tone={STATUS_TONE[e.status]}>{VALIDATION_LABELS[e.status]}</Pill>
                    <p className="text-[11px] text-brand-muted mt-1">{e.origin === "AI_EXTRACTED" ? "AI-suggested" : "Entered manually"}</p>
                    {e.reviewer && <p className="text-[11px] text-brand-muted">Reviewed by {e.reviewer.user.name}</p>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      {can(actor.role, "evidence.extract") && all.length > 0 && (
        <Panel title="AI-assisted extraction">
          {aiGate.ok ? (
            <AiExtractPanel documentId={doc.id} batches={batches} reviewHref={`${FP_BASE_PATH}/review?origin=AI_EXTRACTED&doc=${doc.id}`} />
          ) : (
            <p className="text-sm text-brand-muted">Not available for this document: {aiGate.reason}</p>
          )}
        </Panel>
      )}

      {canEdit && (
        <Panel title="Record evidence from this document">
          <div id="add" className="scroll-mt-6" />
          <p className="text-xs text-brand-muted mb-4">
            Record one piece of information per entry, with its exact location. It goes to the review queue; it is not used in analysis or reports until another
            team member validates it against the original.
          </p>
          <ExtractForm key={`${sp.lt}-${sp.loc}`} documentId={doc.id} initialLocatorType={sp.lt} initialLocator={sp.loc} />
        </Panel>
      )}
    </div>
  );
}
