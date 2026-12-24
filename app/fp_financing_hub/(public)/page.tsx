import Link from "next/link";
import PublicFooter from "@/components/fp-hub/PublicFooter";
import { FP_PUBLIC_PATH as BASE } from "@/lib/fp-hub/constants";
import { fpPublicAvailable, publicInsights, publicSnapshots } from "@/lib/fp-hub/public";
import { SNAPSHOT_LEVELS } from "@/lib/fp-hub/snapshot";

export const dynamic = "force-dynamic";
export const metadata = { title: { absolute: "Family Planning Financing Intelligence Hub | Astellic" } };

export default async function FpHubHome() {
  const [{ snapshots }, summaries] = fpPublicAvailable() ? await Promise.all([publicSnapshots(), publicInsights()]) : [{ snapshots: [] }, { insights: [], docs: {} }];
  const levels = Object.entries(SNAPSHOT_LEVELS).filter(([k]) => snapshots.some((s) => s.level === k));
  const sources = Object.keys(summaries.docs).length;
  const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "Africa/Blantyre" });

  return (
    <div>
      <header className="bg-brand-light">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
          <h1 className="font-serif text-3xl font-semibold text-brand-navy sm:text-4xl">Family Planning Financing Intelligence Hub</h1>
          <p className="mt-3 max-w-3xl text-base text-gray-700">
            Financing snapshots for decision-makers: how family planning is paid for, where the gaps are and what is at stake, drawn from all the vetted evidence for each place.
          </p>
          <p className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold">
            <Link href={`${BASE}/summaries`} className="text-brand-teal hover:underline">
              Evidence summaries{summaries.insights.length > 0 && ` (${summaries.insights.length})`}
            </Link>
            <Link href={`${BASE}/sources`} className="text-brand-teal hover:underline">
              Sources{sources > 0 && ` (${sources})`}
            </Link>
          </p>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        {snapshots.length === 0 ? (
          <p className="max-w-2xl text-base text-gray-700">The first financing snapshots are being prepared. They will appear here once they have been checked against the evidence.</p>
        ) : (
          levels.map(([k, label]) => (
            <section key={k} className="mb-12">
              <h2 className="border-b border-gray-200 pb-2 font-serif text-xl font-semibold text-brand-navy">{label}</h2>
              <ul className="mt-6 grid gap-6 md:grid-cols-2">
                {snapshots
                  .filter((s) => s.level === k)
                  .sort((a, b) => a.area.localeCompare(b.area))
                  .map((s) => (
                    <li key={s.id}>
                      <Link href={`${BASE}/insights/${s.ref}`} className="group flex h-full flex-col rounded-lg border border-gray-200 p-6 hover:border-brand-navy">
                        <span className="text-sm font-semibold text-brand-teal">{s.area}</span>
                        <span className="mt-1 text-lg font-semibold leading-snug text-brand-navy group-hover:underline">{s.title}</span>
                        {s.content.figures.length > 0 && (
                          <span className="mt-4 grid grid-cols-2 gap-4 border-t border-gray-100 pt-4">
                            {s.content.figures.slice(0, 2).map((f, i) => (
                              <span key={i}>
                                <span className="block text-xl font-semibold text-brand-navy">{f.value}</span>
                                <span className="mt-0.5 block text-xs leading-snug text-gray-700">
                                  {f.label} ({f.period})
                                </span>
                              </span>
                            ))}
                          </span>
                        )}
                        <span className="mt-auto pt-4 text-xs text-brand-muted">
                          {s.docRefs.length} source{s.docRefs.length === 1 ? "" : "s"} · evidence as of {date.format(s.evidenceAt)}
                        </span>
                      </Link>
                    </li>
                  ))}
              </ul>
            </section>
          ))
        )}
        <PublicFooter />
      </div>
    </div>
  );
}
