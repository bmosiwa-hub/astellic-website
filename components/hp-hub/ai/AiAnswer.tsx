import Link from "next/link";
import type { ReactNode } from "react";

export interface AiSourceView {
  id: string;
  title: string;
  slug: string;
  fullText: boolean;
}

/** Renders **bold** and [D1] citations within a line of answer text (no HTML is ever injected). */
function inline(text: string, sources: Map<string, AiSourceView>, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|\[(D\d{1,2}(?:\s*,\s*D\d{1,2})*)\]/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let n = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined) out.push(<strong key={`${keyBase}-b${n++}`}>{m[1]}</strong>);
    else {
      const ids = m[2].split(/\s*,\s*/);
      out.push(
        <sup key={`${keyBase}-c${n++}`} className="whitespace-nowrap">
          [
          {ids.map((id, i) => {
            const s = sources.get(id);
            return (
              <span key={id}>
                {i > 0 && ", "}
                {s ? (
                  <Link href={`/hp-hub/documents/${s.slug}`} title={s.title} className="text-brand-teal hover:underline">
                    {id}
                  </Link>
                ) : (
                  id
                )}
              </span>
            );
          })}
          ]
        </sup>,
      );
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Plain-text answer with paragraphs, "- " bullets, bold and linked citations. */
export function AiAnswerText({ text, sources }: { text: string; sources: AiSourceView[] }) {
  const map = new Map(sources.map((s) => [s.id, s]));
  const blocks: ReactNode[] = [];
  let bullets: string[] = [];
  const flush = () => {
    if (!bullets.length) return;
    const k = blocks.length;
    blocks.push(
      <ul key={`ul${k}`} className="list-disc pl-5 space-y-1">
        {bullets.map((b, i) => (
          <li key={i}>{inline(b, map, `l${k}-${i}`)}</li>
        ))}
      </ul>,
    );
    bullets = [];
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const bullet = line.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/);
    if (bullet) {
      bullets.push(bullet[1]);
      continue;
    }
    flush();
    if (!line) continue;
    const k = blocks.length;
    const heading = line.match(/^#{1,4}\s+(.*)$/);
    blocks.push(
      heading ? (
        <p key={`h${k}`} className="font-semibold text-brand-navy">
          {inline(heading[1], map, `h${k}`)}
        </p>
      ) : (
        <p key={`p${k}`}>{inline(line, map, `p${k}`)}</p>
      ),
    );
  }
  flush();
  return <div className="space-y-3 text-[15px] leading-relaxed text-gray-800">{blocks}</div>;
}

export function AiSourcesList({ sources }: { sources: AiSourceView[] }) {
  if (!sources.length) return null;
  return (
    <div className="mt-4 border-t border-gray-200 pt-3">
      <p className="text-xs font-bold uppercase tracking-wider text-brand-muted mb-1.5">Sources in HP-Hub</p>
      <ol className="space-y-1 text-sm">
        {sources.map((s) => (
          <li key={s.id} className="flex gap-2">
            <span className="text-brand-muted shrink-0">{s.id}</span>
            <span className="min-w-0">
              <Link href={`/hp-hub/documents/${s.slug}`} className="text-brand-navy hover:text-brand-teal hover:underline">
                {s.title}
              </Link>
              <span className="text-brand-muted text-xs"> · {s.fullText ? "full text" : "catalogue details only"}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function AiDisclaimer() {
  return (
    <p className="text-xs text-brand-muted">
      AI-generated from HP-Hub&rsquo;s records. It can make mistakes, so check the original documents before relying on it.
    </p>
  );
}

/** "Need deeper analysis?" prompt leading to the Astellic contact page. */
export function DeeperAnalysisCta({ topic }: { topic?: string }) {
  const href = `/about/contact${topic ? `?subject=${encodeURIComponent(topic.slice(0, 200))}` : ""}`;
  return (
    <div className="rounded-lg bg-brand-navy text-white px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-6">
      <div className="min-w-0">
        <p className="font-semibold">Need deeper analysis?</p>
        <p className="text-sm text-white/80">
          Astellic&rsquo;s team can go further: policy reviews, comparisons, costing and implementation advice.
        </p>
      </div>
      <Link
        href={href}
        className="shrink-0 inline-flex items-center justify-center h-11 px-5 rounded bg-brand-gold hover:bg-[#b8973f] text-white font-semibold"
      >
        Contact Astellic
      </Link>
    </div>
  );
}
