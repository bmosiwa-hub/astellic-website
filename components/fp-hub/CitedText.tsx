import { CITE_RE } from "@/lib/fp-hub/report-model";

/** Text with citation tokens shown as numbered links to the reference list. */
export default function CitedText({ text, numbers }: { text: string; numbers: Map<string, number> }) {
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(CITE_RE)) {
    out.push(text.slice(last, m.index));
    const n = numbers.get(m[1]);
    out.push(
      n ? (
        <a key={m.index} href={`#cite-${n}`} title={m[1]} className="text-brand-teal font-semibold hover:underline">
          [{n}]
        </a>
      ) : (
        <span key={m.index} className="text-red-700 font-semibold" title="Not found">
          {m[0]}
        </span>
      ),
    );
    last = (m.index ?? 0) + m[0].length;
  }
  out.push(text.slice(last));
  return <>{out}</>;
}
