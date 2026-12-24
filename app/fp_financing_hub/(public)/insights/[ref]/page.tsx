import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import PrintButton from "@/components/fp-hub/PrintButton";
import PublicFooter from "@/components/fp-hub/PublicFooter";
import SnapshotView from "@/components/fp-hub/SnapshotView";
import { FP_PUBLIC_PATH as BASE } from "@/lib/fp-hub/constants";
import { currentSnapshotRef, fpPublicAvailable, publicSnapshots } from "@/lib/fp-hub/public";
import { SNAPSHOT_LEVELS } from "@/lib/fp-hub/snapshot";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ ref: string }> };

const load = cache(async (ref: string) => {
  if (!fpPublicAvailable() || !/^SNP-\d{1,8}$/.test(ref)) return null;
  const { snapshots, docs } = await publicSnapshots();
  const s = snapshots.find((x) => x.ref === ref);
  return s ? { s, docs } : null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = await load((await params).ref);
  return r ? { title: `${r.s.area}: family planning financing snapshot`, description: r.s.title } : {};
}

export default async function PublicSnapshotPage({ params }: Props) {
  const { ref } = await params;
  const r = await load(ref);
  if (!r) {
    const newer = fpPublicAvailable() ? await currentSnapshotRef(ref) : null;
    if (newer) redirect(`${BASE}/insights/${newer}`);
    notFound();
  }
  const { s, docs } = r;
  const wide = s.level !== "COUNTRY" && s.level !== "MULTI_COUNTRY";
  const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "Africa/Blantyre" }).format(s.evidenceAt);

  return (
    <article className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <Link href={BASE} className="text-xs font-semibold text-brand-teal hover:underline print:hidden">
        ← Insights
      </Link>
      <div className="mb-10 mt-4">
        <p className="text-sm font-semibold text-brand-teal">
          {s.area} · Family planning financing snapshot
        </p>
        <h1 className="mt-2 max-w-4xl font-serif text-3xl font-semibold leading-tight text-brand-navy sm:text-4xl">{s.title}</h1>
        <p className="mt-3 text-sm text-brand-muted">
          {SNAPSHOT_LEVELS[s.level]} level · {s.docRefs.length} source{s.docRefs.length === 1 ? "" : "s"} · evidence as of {date} · {s.ref}
        </p>
        {wide && s.countries.length > 0 && (
          <p className="mt-1 max-w-3xl text-sm text-brand-muted">
            Based on documents about several countries and on those the hub holds for: {s.countries.join(", ")}. It does not cover every country.
          </p>
        )}
        <div className="mt-5">
          <PrintButton />
        </div>
      </div>
      <SnapshotView content={s.content} docs={docs} />
      <p className="mt-10 hidden text-xs text-brand-muted print:block">Astellic, Family Planning Financing Intelligence Hub: astellic.com{BASE}. Amounts are as printed in the source.</p>
      <PublicFooter />
    </article>
  );
}
