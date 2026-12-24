import Link from "next/link";
import InsightChart from "@/components/fp-hub/InsightChart";
import type { SourceDoc } from "@/components/fp-hub/InsightSources";
import { SNAPSHOT_TOPICS, snapshotDocRefs, snapshotSources, type SnapshotContent } from "@/lib/fp-hub/snapshot";

/** A financing snapshot laid out to be read, or printed, by a policymaker. Numbered notes lead to the sources and exact quotes at the end. */
export default function SnapshotView({ content: c, docs }: { content: SnapshotContent; docs: Record<string, SourceDoc> }) {
  const refs = snapshotDocRefs(c);
  const all = snapshotSources(c);
  const notes = (sources: { ref: string }[]) => {
    const ns = [...new Set(sources.map((s) => refs.indexOf(s.ref) + 1))].sort((a, b) => a - b);
    return (
      <span className="whitespace-nowrap text-xs font-semibold">
        {" "}
        {ns.map((n) => (
          <a key={n} href={`#source-${n}`} aria-label={`Source ${n}`} className="mr-0.5 text-brand-teal hover:underline">
            [{n}]
          </a>
        ))}
      </span>
    );
  };
  const h2 = "font-serif text-xl font-semibold text-brand-navy";

  return (
    <div className="space-y-12">
      <section aria-label="Main message" className="border-l-4 border-brand-teal pl-5">
        <p className="max-w-3xl whitespace-pre-wrap text-lg leading-relaxed text-brand-navy">{c.bottomLine}</p>
      </section>

      {c.figures.length > 0 && (
        <section>
          <h2 className={h2}>Key figures</h2>
          <dl className="mt-4 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-3">
            {c.figures.map((f, i) => (
              <div key={i} className="flex flex-col border-t-2 border-brand-navy pt-3">
                <dt className="order-2 mt-1 text-sm leading-snug text-gray-700">{f.label}</dt>
                <dd className="order-1 text-2xl font-semibold text-brand-navy">{f.value}</dd>
                <dd className="order-3 mt-1 text-xs text-brand-muted">
                  {f.period}
                  {notes([f])}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {c.sections.map((s, i) => (
        <section key={i} className={s.chart ? "grid gap-x-10 gap-y-4 lg:grid-cols-[3fr_2fr]" : "max-w-3xl"}>
          <div>
            <p className="text-xs font-semibold text-brand-teal">{SNAPSHOT_TOPICS[s.topic] ?? s.topic}</p>
            <h2 className={`${h2} mt-1 leading-snug`}>{s.headline}</h2>
            <p className="mt-3 whitespace-pre-wrap text-base leading-relaxed text-gray-800">
              {s.text}
              {notes(s.sources)}
            </p>
          </div>
          {s.chart && (
            <div>
              <InsightChart chart={s.chart} />
              <p className="mt-2 text-xs text-brand-muted">Source:{notes(s.chart.points)}</p>
            </div>
          )}
        </section>
      ))}

      {c.comparison && (
        <section>
          <h2 className={h2}>{c.comparison.title}</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead>
                <tr className="border-b-2 border-brand-navy text-brand-navy">
                  <th scope="col" className="py-2 pr-4 font-semibold">
                    Country
                  </th>
                  {c.comparison.columns.map((x, i) => (
                    <th key={i} scope="col" className="py-2 pr-4 font-semibold">
                      {x}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {c.comparison.rows.map((r) => (
                  <tr key={r.country} className="border-b border-gray-200 align-top">
                    <th scope="row" className="py-3 pr-4 font-semibold text-brand-navy">
                      {r.country}
                    </th>
                    {r.cells.map((x, i) => (
                      <td key={i} className="py-3 pr-4">
                        {x ? (
                          <>
                            <span className="font-semibold tabular-nums text-brand-navy">{x.value}</span>
                            <span className="block text-xs text-brand-muted">
                              {x.period}
                              {notes([x])}
                            </span>
                          </>
                        ) : (
                          <span className="text-xs italic text-brand-muted">Data not available</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {c.comparison.note && <p className="mt-3 max-w-3xl text-sm text-gray-700">{c.comparison.note}</p>}
        </section>
      )}

      {c.considerations.length > 0 && (
        <section className="rounded-lg bg-brand-light p-6">
          <h2 className={h2}>Points for decision</h2>
          <ol className="mt-4 max-w-3xl list-decimal space-y-3 pl-5 text-base leading-relaxed text-gray-800 marker:font-semibold marker:text-brand-navy">
            {c.considerations.map((x, i) => (
              <li key={i}>
                {x.text}
                {notes(x.sources)}
              </li>
            ))}
          </ol>
        </section>
      )}

      {c.gaps.length > 0 && (
        <section className="max-w-3xl">
          <h2 className={h2}>What the evidence doesn&rsquo;t show</h2>
          <ul className="mt-4 list-disc space-y-2 pl-5 text-base text-gray-800">
            {c.gaps.map((g, i) => (
              <li key={i}>{g}</li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className={h2}>Sources</h2>
        <ol className="mt-4 max-w-4xl space-y-3 text-sm">
          {refs.map((ref, n) => {
            const d = docs[ref];
            const quotes = [...new Map(all.filter((s) => s.ref === ref).map((s) => [`${s.locator}|${s.quote}`, s])).values()];
            return (
              <li key={ref} id={`source-${n + 1}`} className="grid scroll-mt-24 grid-cols-[2.25rem_1fr] rounded target:bg-brand-light">
                <span className="font-semibold text-brand-teal">[{n + 1}]</span>
                <div className="min-w-0">
                  {d ? (
                    <Link href={d.href} className="font-semibold text-brand-navy hover:underline">
                      {d.title}
                    </Link>
                  ) : (
                    <span className="font-semibold text-brand-navy">{ref}</span>
                  )}
                  {d && (d.publisher || d.year) && <span className="text-brand-muted"> · {[d.publisher, d.year].filter(Boolean).join(", ")}</span>}
                  <details data-evidence className="mt-1 text-xs">
                    <summary className="cursor-pointer text-brand-teal">
                      {quotes.length} quote{quotes.length === 1 ? "" : "s"} relied on
                    </summary>
                    <ul className="mt-2 space-y-1 border-l-2 border-brand-teal/40 pl-3">
                      {quotes.map((s, i) => (
                        <li key={i} className="text-gray-700">
                          <span className="italic">&ldquo;{s.quote}&rdquo;</span> <span className="text-brand-muted">({s.locator})</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                </div>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
