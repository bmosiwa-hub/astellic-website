import { POSITION_LABELS, QUADRANT_LABELS } from "@/lib/fp-hub/stakeholders";

const COLOR: Record<string, string> = { SUPPORTIVE: "#0f766e", NEUTRAL: "#6b7280", OPPOSED: "#b91c1c", MIXED: "#b45309", UNKNOWN: "#9ca3af" };

/**
 * Influence (y) × interest (x) on the 1–5 scales. Points sharing a cell are
 * spread inside it. Numbers match the list beside the matrix. Hypotheses are
 * drawn hollow so they can't be mistaken for documented positions.
 */
export default function StakeholderMatrix({ items }: { items: { n: number; name: string; influence: number; interest: number; position: string | null; documented: boolean }[] }) {
  const size = 420;
  const pad = 40;
  const cell = (size - pad) / 5;
  const groups = new Map<string, typeof items>();
  for (const it of items) groups.set(`${it.interest}-${it.influence}`, [...(groups.get(`${it.interest}-${it.influence}`) ?? []), it]);
  const pos = (it: (typeof items)[number]) => {
    const g = groups.get(`${it.interest}-${it.influence}`)!;
    const i = g.indexOf(it);
    const per = Math.ceil(Math.sqrt(g.length));
    const dx = ((i % per) + 0.5) / per;
    const dy = (Math.floor(i / per) + 0.5) / per;
    return { x: pad + (it.interest - 1) * cell + dx * cell, y: (5 - it.influence) * cell + dy * cell };
  };
  const mid = pad + 2 * cell; // boundary between 2 and 3
  const midY = 3 * cell;
  return (
    <figure>
      <svg viewBox={`0 0 ${size} ${size}`} className="w-full max-w-md" role="img" aria-label="Influence–interest matrix. The numbered list beside it gives the same information.">
        <rect x={pad} y={0} width={size - pad} height={size - pad} fill="#f9fafb" stroke="#e5e7eb" />
        <line x1={mid} y1={0} x2={mid} y2={size - pad} stroke="#d1d5db" strokeDasharray="4 3" />
        <line x1={pad} y1={midY} x2={size} y2={midY} stroke="#d1d5db" strokeDasharray="4 3" />
        <text x={mid + 6} y={14} fontSize="10" fill="#6b7280">{QUADRANT_LABELS.MANAGE_CLOSELY}</text>
        <text x={pad + 6} y={14} fontSize="10" fill="#6b7280">{QUADRANT_LABELS.KEEP_SATISFIED}</text>
        <text x={mid + 6} y={size - pad - 6} fontSize="10" fill="#6b7280">{QUADRANT_LABELS.KEEP_INFORMED}</text>
        <text x={pad + 6} y={size - pad - 6} fontSize="10" fill="#6b7280">{QUADRANT_LABELS.MONITOR}</text>
        {[1, 2, 3, 4, 5].map((v) => (
          <g key={v}>
            <text x={pad + (v - 0.5) * cell} y={size - pad + 14} fontSize="10" textAnchor="middle" fill="#6b7280">{v}</text>
            <text x={pad - 8} y={(5 - v + 0.5) * cell + 3} fontSize="10" textAnchor="end" fill="#6b7280">{v}</text>
          </g>
        ))}
        <text x={pad + (size - pad) / 2} y={size - 6} fontSize="11" textAnchor="middle" fill="#1f2a44">Interest →</text>
        <text x={10} y={(size - pad) / 2} fontSize="11" textAnchor="middle" fill="#1f2a44" transform={`rotate(-90 10 ${(size - pad) / 2})`}>Influence →</text>
        {items.map((it) => {
          const p = pos(it);
          const c = COLOR[it.position ?? "UNKNOWN"];
          return (
            <g key={it.n}>
              <title>{`${it.n}. ${it.name}: ${POSITION_LABELS[it.position ?? "UNKNOWN"]}${it.documented ? "" : " (hypothesis)"}`}</title>
              <circle cx={p.x} cy={p.y} r={10} fill={it.documented ? c : "#fff"} stroke={c} strokeWidth={2} />
              <text x={p.x} y={p.y + 3.5} fontSize="10" textAnchor="middle" fill={it.documented ? "#fff" : c} fontWeight="600">{it.n}</text>
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-3 text-[11px] text-gray-700">
        {Object.entries(POSITION_LABELS).map(([k, l]) => (
          <span key={k} className="inline-flex items-center gap-1">
            <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: COLOR[k] }} />
            {l}
          </span>
        ))}
        <span className="inline-flex items-center gap-1">
          <span className="inline-block w-2.5 h-2.5 rounded-full border-2 border-gray-500 bg-white" /> Hollow = analytical hypothesis
        </span>
      </figcaption>
    </figure>
  );
}
