import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import PublicCover from "@/components/fp-hub/PublicCover";
import { DOC_TYPE_LABELS, EXTRACT_KIND_LABELS, LOCATOR_LABELS, STATEMENT_LABELS } from "@/lib/fp-hub/constants";
import { valueLine } from "@/lib/fp-hub/evidence-queries";
import { insightDocRefs } from "@/lib/fp-hub/insights";
import { fpPublicAvailable, getPublicDocument, publicInsights, publicSnapshots } from "@/lib/fp-hub/public";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ ref: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  if (!fpPublicAvailable()) return {};
  const doc = await getPublicDocument((await params).ref);
  return doc ? { title: doc.title.slice(0, 90) } : {};
}

export default async function PublicSourcePage({ params }: Props) {
  if (!fpPublicAvailable()) notFound();
  const doc = await getPublicDocument((await params).ref);
  if (!doc) notFound();
  const kind = DOC_TYPE_LABELS[doc.docType] ?? "Document";
  const [{ snapshots }, { insights }] = await Promise.all([publicSnapshots(), publicInsights()]);
  const cited = [
    ...snapshots.filter((s) => s.docRefs.includes(doc.ref)).map((s) => ({ id: s.id, href: `/fp_financing_hub/insights/${s.ref}`, text: `${s.area}: ${s.title}` })),
    ...insights.filter((i) => insightDocRefs(i).includes(doc.ref)).map((i) => ({ id: i.id, href: `/fp_financing_hub/summaries#${i.ref}`, text: i.headline })),
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <Link href="/fp_financing_hub/sources" className="text-xs font-semibold text-brand-teal hover:underline">
        ← Sources
      </Link>
      <div className="mt-4 grid gap-8 md:grid-cols-[200px_1fr]">
        <div className="max-w-[200px]">
          <PublicCover docRef={doc.ref} title={doc.title} kind={kind} hasImage={doc.thumbnailPath !== "NONE" && Boolean(doc.thumbnailPath || doc.sourceUrl)} />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-brand-teal">{kind}</p>
          <h1 className="mt-1 font-serif text-2xl font-semibold leading-snug text-brand-navy sm:text-3xl">{doc.title}</h1>
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-brand-muted">Publisher</dt>
            <dd className="text-gray-900">{doc.publisher ?? "Not stated"}</dd>
            <dt className="text-brand-muted">Year</dt>
            <dd className="text-gray-900">{doc.publicationYear ?? "Not stated"}</dd>
            <dt className="text-brand-muted">Country</dt>
            <dd className="text-gray-900">{doc.country?.name ?? "Global / several countries"}</dd>
            <dt className="text-brand-muted">Reference</dt>
            <dd className="font-mono text-gray-900">{doc.ref}</dd>
          </dl>
          {doc.sourceUrl ? (
            <a
              href={doc.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-flex h-10 items-center rounded bg-brand-navy px-4 text-sm font-semibold text-white hover:bg-brand-teal"
            >
              Open the original document ↗
            </a>
          ) : (
            <p className="mt-5 text-sm text-brand-muted">The original is not available online.</p>
          )}
          {doc.sourceUrl && <p className="mt-2 break-all text-xs text-gray-500">{doc.sourceUrl}</p>}
        </div>
      </div>

      <section className="mt-12">
        <h2 className="font-serif text-xl font-semibold text-brand-navy">Insights and summaries using this source</h2>
        {cited.length === 0 ? (
          <p className="mt-2 text-sm text-gray-700">None published yet.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {cited.map((i) => (
              <li key={i.id} className="text-sm">
                <Link href={i.href} className="font-semibold text-brand-navy hover:text-brand-teal hover:underline">
                  {i.text}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {doc.extracts.length > 0 && (
      <section className="mt-12">
        <h2 className="font-serif text-xl font-semibold text-brand-navy">Validated findings</h2>
        <p className="mt-1 text-sm text-gray-700">
          Evidence recorded from this document by Astellic&rsquo;s analysts and checked by a reviewer against the source. Each shows where in the document it comes from.
        </p>
          <ol className="mt-5 space-y-4">
            {doc.extracts.map((e) => {
              const v = ((e.currentValue ?? e.originalValue) ?? {}) as Record<string, unknown>;
              const line = valueLine(v);
              return (
                <li key={e.id} id={e.ref} className="rounded border border-gray-200 p-4">
                  <p className="text-xs text-brand-muted">
                    <span className="font-mono">{e.ref}</span> · {EXTRACT_KIND_LABELS[e.kind]} · {STATEMENT_LABELS[e.statementType]}
                    {e.thematicCategory ? ` · ${e.thematicCategory}` : ""}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-brand-navy">{String(v.text ?? e.summary)}</p>
                  {line && <p className="mt-0.5 text-sm text-brand-navy">{line}</p>}
                  <div className="mt-2 border-l-2 border-brand-teal/40 pl-3 text-sm">
                    <p className="text-xs text-brand-muted">
                      {LOCATOR_LABELS[e.locatorType] ?? "Location"}: <span className="font-semibold text-brand-navy">{e.locator}</span>
                    </p>
                    {e.quote && <p className="mt-1 whitespace-pre-wrap italic text-gray-800">&ldquo;{e.quote}&rdquo;</p>}
                  </div>
                  <p className="mt-2 text-[11px] text-green-800">
                    Validated{e.status === "AMENDED" ? " (corrected by the reviewer)" : ""}
                    {e.reviewedAt ? ` on ${e.reviewedAt.toISOString().slice(0, 10)}` : ""}
                  </p>
                </li>
              );
            })}
          </ol>
      </section>
      )}
    </div>
  );
}
