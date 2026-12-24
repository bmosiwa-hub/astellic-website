import Link from "next/link";
import { FP_PUBLIC_PATH as BASE } from "@/lib/fp-hub/constants";

/** How the hub works, and the way to its other pages. */
export default function PublicFooter() {
  return (
    <div className="mt-14 border-t border-gray-200 pt-5 text-xs leading-relaxed text-brand-muted print:hidden">
      <p className="max-w-3xl">
        How this works: evidence is searched for online and added by Astellic, and an administrator vets each document before it is analysed. Summaries and insights are drafted with AI from the vetted evidence, checked against
        the exact words of their sources, and approved by an administrator before they appear here. Amounts are as printed in the source.
      </p>
      <p className="mt-3 flex flex-wrap gap-4">
        <Link href={BASE} className="text-brand-navy hover:underline">
          Insights
        </Link>
        <Link href={`${BASE}/summaries`} className="text-brand-navy hover:underline">
          Evidence summaries
        </Link>
        <Link href={`${BASE}/sources`} className="text-brand-navy hover:underline">
          All sources
        </Link>
        <Link href={`${BASE}/portal`} className="text-brand-navy hover:underline">
          Team sign-in
        </Link>
      </p>
    </div>
  );
}
