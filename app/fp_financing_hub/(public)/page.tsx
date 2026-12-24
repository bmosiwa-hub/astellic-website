import Link from "next/link";
import InsightChart from "@/components/fp-hub/InsightChart";
import InsightSources from "@/components/fp-hub/InsightSources";
import { INSIGHT_THEMES } from "@/lib/fp-hub/constants";
import type { InsightChart as Chart, InsightSource } from "@/lib/fp-hub/insights";
import { insightDocRefs } from "@/lib/fp-hub/insights";
import { fpPublicAvailable, publicInsights } from "@/lib/fp-hub/public";

export const dynamic = "force-dynamic";
export const metadata = { title: { absolute: "Family Planning Financing Intelligence Hub | Astellic" } };

const BASE = "/fp_financing_hub";

export default async function FpHubHome({ searchParams }: { searchParams: Promise<{ country?: string; theme?: string }> }) {
  const sp = await searchParams;
  const { insights, docs } = fpPublicAvailable() ? await publicInsights() : { insights: [], docs: {} };

  const places = [
    ...new Map(
      insights
        .filter((i) => i.countryId)
        .sort((a, b) => a.country!.sortOrder - b.country!.sortOrder)
        .map((i) => [i.countryId!, { code: (i.country!.isoCode ?? i.countryId!).toLowerCase(), name: i.country!.name ?? "", id: i.countryId as string | null }]),
    ).values(),
    ...(insights.some((i) => !i.countryId) ? [{ code: "global", name: "Global", id: null as string | null }] : []),
  ];
  const place = places.find((p) => p.code === sp.country);
  const here = place ? insights.filter((i) => i.countryId === place.id) : insights;
  const themes = Object.entries(INSIGHT_THEMES).filter(([k]) => here.some((i) => i.theme === k && i.kind === "FINDING"));
  const theme = themes.find(([k]) => k === sp.theme)?.[0];
  const findings = here.filter((i) => i.kind === "FINDING" && (!theme || i.theme === theme));
  const gaps = here.filter((i) => i.kind === "GAP" && (!theme || i.theme === theme));
  const sourceCount = new Set(insights.flatMap(insightDocRefs)).size;
  const updated = insights[0]?.publishedAt;

  const href = (p: { country?: string; theme?: string }) => {
    const qs = new URLSearchParams(Object.entries(p).filter(([, v]) => v) as [string, string][]).toString();
    return qs ? `${BASE}?${qs}` : BASE;
  };
  const chip = (key: string, label: string, on: boolean, to: string) => (
    <Link key={key} href={to} aria-current={on ? "true" : undefined} className={`rounded-full border px-3 py-1 text-xs font-semibold ${on ? "border-brand-navy bg-brand-navy text-white" : "border-gray-300 text-brand-navy hover:border-brand-navy"}`}>
      {label}
    </Link>
  );

  return (
    <div>
      <header className="bg-brand-light">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
          <h1 className="font-serif text-3xl font-semibold text-brand-navy sm:text-4xl">Family Planning Financing Intelligence Hub</h1>
          <p className="mt-3 max-w-3xl text-base text-gray-700">
            What the evidence says about how family planning is paid for: budgets, spending, donor funding and contraceptive supplies, and what it means for decisions.
          </p>
          {insights.length > 0 && (
            <p className="mt-5 text-sm text-brand-navy">
              <strong>{insights.length}</strong> insight{insights.length === 1 ? "" : "s"} from{" "}
              <Link href={`${BASE}/sources`} className="font-semibold text-brand-teal hover:underline">
                {sourceCount} vetted source{sourceCount === 1 ? "" : "s"}
              </Link>
              {updated && ` · updated ${new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "Africa/Blantyre" }).format(updated)}`}
            </p>
          )}
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        {insights.length === 0 ? (
          <p className="max-w-2xl text-base text-gray-700">The first insights are being prepared. They will appear here once the evidence behind them has been checked.</p>
        ) : (
          <>
            <nav aria-label="Filter insights" className={places.length > 1 || themes.length > 1 ? "mb-12 space-y-3" : "hidden"}>
              {places.length > 1 && (
                <div className="flex flex-wrap gap-2">
                  {chip("all", "All places", !place, href({ theme }))}
                  {places.map((p) => chip(p.code, p.name, place?.code === p.code, href({ country: p.code, theme })))}
                </div>
              )}
              {themes.length > 1 && (
                <div className="flex flex-wrap gap-2">
                  {chip("all", "All topics", !theme, href({ country: place?.code }))}
                  {themes.map(([k, label]) => chip(k, label, theme === k, href({ country: place?.code, theme: k })))}
                </div>
              )}
            </nav>

            {themes
              .filter(([k]) => !theme || k === theme)
              .map(([k, label]) => (
                <section key={k} className="mb-12">
                  <h2 className="border-b border-gray-200 pb-2 font-serif text-xl font-semibold text-brand-navy">{label}</h2>
                  <div className="mt-6 space-y-10">
                    {findings
                      .filter((i) => i.theme === k)
                      .map((i) => {
                        const chart = i.chart as Chart | null;
                        return (
                          <article key={i.id} id={i.ref} className={chart ? "grid gap-x-10 lg:grid-cols-[3fr_2fr]" : "max-w-3xl"}>
                            <div>
                              {!place && places.length > 1 && <p className="text-xs font-semibold text-brand-teal">{i.country?.name ?? "Global"}</p>}
                              <h3 className="text-lg font-semibold leading-snug text-brand-navy">{i.headline}</h3>
                              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-gray-800">{i.body}</p>
                              {i.implication && (
                                <p className="mt-3 text-sm leading-relaxed text-gray-800">
                                  <strong className="text-brand-navy">Why it matters:</strong> {i.implication}
                                </p>
                              )}
                              <InsightSources sources={i.sources as unknown as InsightSource[]} chart={chart} docs={docs} />
                            </div>
                            {chart && <InsightChart chart={chart} />}
                          </article>
                        );
                      })}
                  </div>
                </section>
              ))}

            {gaps.length > 0 && (
              <section className="rounded-lg bg-brand-light p-6">
                <h2 className="font-serif text-xl font-semibold text-brand-navy">What the evidence doesn&rsquo;t show yet</h2>
                <ul className="mt-4 grid gap-5 md:grid-cols-2">
                  {gaps.map((i) => (
                    <li key={i.id} id={i.ref}>
                      <p className="text-sm font-semibold text-brand-navy">
                        {i.headline}
                        {!place && places.length > 1 && <span className="font-normal text-brand-muted"> ({i.country?.name ?? "Global"})</span>}
                      </p>
                      <p className="mt-1 text-sm text-gray-700">{i.body}</p>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}

        <footer className="mt-14 border-t border-gray-200 pt-5 text-xs leading-relaxed text-brand-muted">
          <p className="max-w-3xl">
            How this works: the hub searches the web for new evidence every week, and Astellic adds its own. An administrator vets each document before it is analysed.
            Insights are drafted by AI from the vetted evidence, checked against the exact words of their sources, and approved by an administrator before they appear here.
            Amounts are as printed in the source.
          </p>
          <p className="mt-3 flex gap-4">
            <Link href={`${BASE}/sources`} className="text-brand-navy hover:underline">
              All sources
            </Link>
            <Link href={`${BASE}/portal`} className="text-brand-navy hover:underline">
              Team sign-in
            </Link>
          </p>
        </footer>
      </div>
    </div>
  );
}
