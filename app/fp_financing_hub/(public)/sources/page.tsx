import Link from "next/link";
import PublicCover from "@/components/fp-hub/PublicCover";
import { DOC_TYPE_LABELS } from "@/lib/fp-hub/constants";
import { insightDocRefs } from "@/lib/fp-hub/insights";
import { fpPublicAvailable, listPublicDocuments, publicCountries, publicInsights, publicSnapshots } from "@/lib/fp-hub/public";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sources" };

const BASE = "/fp_financing_hub/sources";

export default async function FpPublicHome({ searchParams }: { searchParams: Promise<{ q?: string; country?: string; type?: string }> }) {
  const sp = await searchParams;
  if (!fpPublicAvailable()) {
    return <Intro>{<p className="text-sm text-brand-muted">The list isn&rsquo;t available right now. Please try again later.</p>}</Intro>;
  }
  const [countries, { insights }, { snapshots }] = await Promise.all([publicCountries(), publicInsights(), publicSnapshots()]);
  const used = new Map<string, number>();
  for (const refs of [...insights.map(insightDocRefs), ...snapshots.map((s) => s.docRefs)]) for (const ref of refs) used.set(ref, (used.get(ref) ?? 0) + 1);
  const country = countries.find((c) => c.code === sp.country);
  const global = sp.country === "global";
  const type = sp.type && sp.type in DOC_TYPE_LABELS ? sp.type : "";
  const docs = await listPublicDocuments({ q: sp.q, countryId: country?.id, global, type });
  const href = (p: Record<string, string | undefined>) => {
    const qs = new URLSearchParams(Object.entries({ q: sp.q, country: sp.country, type, ...p }).filter(([, v]) => v) as [string, string][]).toString();
    return qs ? `${BASE}?${qs}` : BASE;
  };
  const chip = (label: string, on: boolean, to: string) => (
    <Link key={label} href={to} className={`rounded-full border px-3 py-1 text-xs font-semibold ${on ? "border-brand-navy bg-brand-navy text-white" : "border-gray-300 text-brand-navy hover:border-brand-navy"}`}>
      {label}
    </Link>
  );

  return (
    <Intro>
      <form action={BASE} className="flex flex-wrap gap-2" role="search">
        {sp.country && <input type="hidden" name="country" value={sp.country} />}
        {type && <input type="hidden" name="type" value={type} />}
        <label className="sr-only" htmlFor="q">
          Search documents
        </label>
        <input id="q" name="q" defaultValue={sp.q ?? ""} placeholder="Search by title or publisher" className="h-10 min-w-0 flex-1 rounded border border-gray-300 px-3 text-sm sm:max-w-md" />
        <button className="h-10 rounded bg-brand-navy px-4 text-sm font-semibold text-white hover:bg-brand-teal">Search</button>
      </form>
      <div className="mt-4 flex flex-wrap gap-2">
        {chip("All countries", !country && !global, href({ country: undefined }))}
        {countries.map((c) => chip(c.name, country?.id === c.id, href({ country: c.code })))}
        {chip("Global", global, href({ country: "global" }))}
      </div>

      <p className="mt-6 text-sm text-brand-muted">
        {docs.length} document{docs.length === 1 ? "" : "s"}
        {sp.q ? ` matching “${sp.q}”` : ""}
        {type ? ` · ${DOC_TYPE_LABELS[type]}` : ""}
        {type && (
          <>
            {" "}
            ·{" "}
            <Link href={href({ type: undefined })} className="text-brand-teal hover:underline">
              all types
            </Link>
          </>
        )}
      </p>
      {docs.length === 0 ? (
        <p className="mt-6 text-sm text-gray-700">No documents yet{sp.q || country || global ? " for this selection" : ""}.</p>
      ) : (
        <ol className="grid grid-cols-2 gap-x-5 gap-y-8 pt-5 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
          {docs.map((d) => (
            <li key={d.id} className="min-w-0">
              <Link href={`${BASE}/${d.ref}`} className="group block">
                <PublicCover docRef={d.ref} title={d.title} kind={DOC_TYPE_LABELS[d.docType] ?? "Document"} hasImage={d.thumbnailPath !== "NONE" && Boolean(d.thumbnailPath || d.sourceUrl)} />
                <h2 className="mt-3 text-sm font-semibold leading-snug text-brand-navy group-hover:text-brand-teal line-clamp-3">{d.title}</h2>
              </Link>
              <p className="mt-1 text-xs text-brand-muted">{[d.publisher, d.publicationYear, d.country?.name ?? "Global"].filter(Boolean).join(" · ")}</p>
              <p className="mt-1 text-xs">
                {used.has(d.ref) ? (
                  <span className="text-brand-teal font-semibold">
                    Cited {used.get(d.ref) === 1 ? "once" : `${used.get(d.ref)} times`}
                  </span>
                ) : (
                  <span className="text-gray-500">Not cited yet</span>
                )}
                {d.sourceUrl && (
                  <>
                    {" · "}
                    <a href={d.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-brand-navy hover:underline">
                      Source ↗
                    </a>
                  </>
                )}
              </p>
            </li>
          ))}
        </ol>
      )}
    </Intro>
  );
}

function Intro({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <Link href="/fp_financing_hub" className="text-xs font-semibold text-brand-teal hover:underline">
        ← Insights
      </Link>
      <h1 className="mt-2 font-serif text-3xl font-semibold text-brand-navy sm:text-4xl">Sources</h1>
      <p className="mt-3 max-w-3xl text-sm text-gray-700">
        The vetted evidence behind the hub&rsquo;s insights and summaries. Each document links to the original.
      </p>
      <div className="mt-8">{children}</div>
      <p className="mt-12 border-t border-gray-100 pt-4 text-xs text-brand-muted">
        Documents are published by their authors; Astellic links to them and does not host them.
        Check the original before citing.{" "}
        <Link href="/fp_financing_hub/portal" className="text-brand-navy hover:underline">
          Team sign-in
        </Link>
      </p>
    </div>
  );
}
