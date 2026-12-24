import type { InsightChart as Chart } from "@/lib/fp-hub/insights";

/** Comparable figures as horizontal bars. Every bar carries its printed value, so the chart reads without colour or hover. */
export default function InsightChart({ chart }: { chart: Chart }) {
  const max = Math.max(...chart.points.map((p) => p.value), 0) || 1;
  return (
    <figure className="mt-4">
      <figcaption className="text-xs font-semibold text-brand-navy">
        {chart.title} <span className="font-normal text-brand-muted">({chart.unit})</span>
      </figcaption>
      <ul className="mt-2 space-y-2">
        {chart.points.map((p, i) => (
          <li key={i} title={`${p.label}: ${p.valueText} ${chart.unit}. “${p.quote}” (${p.ref}, ${p.locator})`} className="grid grid-cols-[minmax(6rem,34%)_1fr] items-center gap-3 rounded hover:bg-gray-50">
            <span className="text-xs text-gray-700">{p.label}</span>
            <span className="flex items-center gap-2 border-l border-gray-300">
              <span className="block h-3 shrink-0 rounded-r bg-brand-teal" style={{ width: `${Math.max((p.value / max) * 75, p.value > 0 ? 0.5 : 0)}%` }} />
              <span className="text-xs font-semibold tabular-nums text-brand-navy">{p.valueText}</span>
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
