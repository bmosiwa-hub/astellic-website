import Link from "next/link";
import PublicCover from "@/components/fp-hub/PublicCover";
import { DOC_TYPE_LABELS } from "@/lib/fp-hub/constants";
import { fpPublicAvailable, listPublicDocuments, publicCountries } from "@/lib/fp-hub/public";

export const dynamic = "force-dynamic";
export const metadata = { title: { absolute: "Family Planning Financing Evidence Library | Astellic" } };

const BASE = "/fp_financing_hub";

export default async function FpPublicHome({ searchParams }: { searchParams: Promise<{ q?: string; country?: string; type?: string }> }) {
  const sp = await searchParams;
  if (!fpPublicAvailable()) {
    return <Intro>{<p className="text-sm text-brand-muted">The library isn&rsquo;t available right now. Please try again later.</p>}</Intro>;
  }
  const countries = await publicCountries();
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
              <Link href={`${BASE}/sources/${d.ref}`} className="group block">
                <PublicCover docRef={d.ref} title={d.title} kind={DOC_TYPE_LABELS[d.docType] ?? "Document"} hasImage={d.thumbnailPath !== "NONE" && Boolean(d.thumbnailPath || d.sourceUrl)} />
                <h2 className="mt-3 text-sm font-semibold leading-snug text-brand-navy group-hover:text-brand-teal line-clamp-3">{d.title}</h2>
              </Link>
              <p className="mt-1 text-xs text-brand-muted">{[d.publisher, d.publicationYear, d.country?.name ?? "Global"].filter(Boolean).join(" · ")}</p>
              <p className="mt-1 text-xs">
                {d._count.extracts > 0 ? (
                  <span className="text-brand-teal font-semibold">
                    {d._count.extracts} validated finding{d._count.extracts === 1 ? "" : "s"}
                  </span>
                ) : (
                  <span className="text-gray-500">Not yet analysed</span>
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
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand-teal">Astellic · Family Planning Financing</p>
      <h1 className="mt-2 font-serif text-3xl font-semibold text-brand-navy sm:text-4xl">Evidence library</h1>
      <p className="mt-3 max-w-3xl text-sm text-gray-700">
        Source documents on family planning financing: budgets, plans, commitments, commodity financing and analyses. Each links to the original. Where Astellic&rsquo;s
        analysts have recorded evidence from a document and a reviewer has validated it, you can read those findings with their exact source location and quote.
      </p>
      <div className="mt-8">{children}</div>
      <p className="mt-12 border-t border-gray-100 pt-4 text-xs text-brand-muted">
        Documents are published by their authors; Astellic links to them and does not host them. Findings show amounts as written in the source, without conversion.
        Check the original before citing.{" "}
        <Link href="/fp_financing_hub/portal" className="text-brand-navy hover:underline">
          Team sign-in
        </Link>
      </p>
    </div>
  );
}
