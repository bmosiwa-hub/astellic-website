import Link from "next/link";
import type { InsightChart, InsightSource } from "@/lib/fp-hub/insights";

export interface SourceDoc {
  ref: string;
  title: string;
  publisher: string | null;
  year: number | null;
  href: string;
}

/** The evidence behind an insight: each document with the exact words relied on. */
export default function InsightSources({ sources, chart, docs }: { sources: InsightSource[]; chart: InsightChart | null; docs: Record<string, SourceDoc> }) {
  const seen = new Set<string>();
  const all = [...sources, ...(chart?.points ?? [])].filter((s) => {
    const k = `${s.ref}|${s.locator}|${s.quote}`;
    return seen.has(k) ? false : (seen.add(k), true);
  });
  const refs = [...new Set(all.map((s) => s.ref))];
  if (!refs.length) return null;
  return (
    <details className="mt-4 border-t border-gray-100 pt-3 text-xs">
      <summary className="cursor-pointer font-semibold text-brand-teal">
        Evidence: {refs.length} source{refs.length === 1 ? "" : "s"}
      </summary>
      <ul className="mt-3 space-y-3">
        {refs.map((ref) => {
          const d = docs[ref];
          return (
            <li key={ref}>
              {d ? (
                <Link href={d.href} className="font-semibold text-brand-navy hover:underline">
                  {d.title}
                </Link>
              ) : (
                <span className="font-semibold text-brand-navy">{ref}</span>
              )}
              {d && (d.publisher || d.year) && <span className="text-brand-muted"> · {[d.publisher, d.year].filter(Boolean).join(", ")}</span>}
              <ul className="mt-1 space-y-1 border-l-2 border-brand-teal/40 pl-3">
                {all
                  .filter((s) => s.ref === ref)
                  .map((s, i) => (
                    <li key={i} className="text-gray-700">
                      <span className="italic">&ldquo;{s.quote}&rdquo;</span> <span className="text-brand-muted">({s.locator})</span>
                    </li>
                  ))}
              </ul>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
