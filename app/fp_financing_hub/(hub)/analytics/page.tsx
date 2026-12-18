import Link from "next/link";
import { Notice, PageHeader, Panel, Table, btnSecondary, inputCls } from "@/components/fp-hub/ui";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { loadAnalytics, STAGES } from "@/lib/fp-hub/analytics";
import { displayValue, type CalcResult, type Term } from "@/lib/fp-hub/calculations";
import { FP_BASE_PATH, SCOPE_LABELS, STAGE_LABELS } from "@/lib/fp-hub/constants";
import { formatMoney } from "@/lib/fp-hub/financing";
import { countryLabel, visibleCountries } from "@/lib/fp-hub/queries";

export const metadata = { title: "Financing analytics" };

const STATUS_STYLE: Record<CalcResult["status"], string> = {
  OK: "text-brand-navy",
  NO_DATA: "text-brand-muted italic",
  NOT_COMPARABLE: "text-amber-800",
  ZERO_DENOMINATOR: "text-amber-800",
};

function Refs({ ids, refs }: { ids: string[]; refs: Record<string, string> }) {
  if (!ids.length) return <span className="text-brand-muted">no records</span>;
  return (
    <>
      {ids.map((id, i) => (
        <span key={id}>
          {i > 0 && ", "}
          <Link href={`${FP_BASE_PATH}/financing/${id}`} className="underline">
            {refs[id] ?? id}
          </Link>
        </span>
      ))}
    </>
  );
}

function TermLine({ t, currency, refs }: { t: Term; currency?: string; refs: Record<string, string> }) {
  return (
    <div className="text-xs">
      <p>
        <span className="font-semibold text-brand-navy">{t.label}:</span> {t.amount != null ? `${currency ?? ""} ${formatMoney(t.amount)}`.trim() : <span className="text-brand-muted">not available</span>}
      </p>
      <p className="text-brand-muted">{t.definition}</p>
      <p>
        Records: <Refs ids={t.recordIds} refs={refs} />
      </p>
    </div>
  );
}

function ResultCard({ r, refs }: { r: CalcResult; refs: Record<string, string> }) {
  const amountTerms = r.unit === "amount" || r.unit === "%";
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4">
      <p className="text-xs font-semibold uppercase tracking-wider text-brand-muted">{r.indicator}</p>
      <p className={`mt-1 text-xl font-semibold tabular-nums ${STATUS_STYLE[r.status]}`}>{displayValue(r)}</p>
      {r.status === "OK" && r.unit === "%" && r.currency && <p className="text-[11px] text-brand-muted">Based on amounts in {r.currency}</p>}
      {r.problems.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-xs text-amber-900">
          {r.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {r.caveats.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-xs text-gray-700">
          {r.caveats.map((c) => (
            <li key={c}>Note: {c}</li>
          ))}
        </ul>
      )}
      <details className="mt-3">
        <summary className="cursor-pointer text-xs font-semibold text-brand-teal">How this is calculated</summary>
        <div className="mt-2 space-y-2">
          <p className="text-xs">
            <span className="font-semibold text-brand-navy">Formula:</span> {r.formula}
          </p>
          {r.numerator && <TermLine t={r.numerator} currency={amountTerms ? r.currency : undefined} refs={refs} />}
          {r.denominator && <TermLine t={r.denominator} currency={amountTerms ? r.currency : undefined} refs={refs} />}
          <p className="text-[11px] text-brand-muted">Only validated records are used. Records are added together only when country, period, scope and currency match.</p>
        </div>
      </details>
    </div>
  );
}

function Pick({ name, label, value, options, placeholder }: { name: string; label: string; value: string; options: [string, string][]; placeholder?: string }) {
  return (
    <label>
      <span className="block text-xs font-semibold text-brand-navy mb-1">{label}</span>
      <select name={name} defaultValue={value} className={inputCls}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </label>
  );
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireFpPage("workspace.view");
  const sp = await searchParams;
  const countries = await visibleCountries(actor.scope);
  const countryId = countries.some((c) => c.id === sp.country) ? sp.country! : "";

  if (!countryId) {
    return (
      <div className="space-y-6 max-w-5xl">
        <PageHeader title="Financing analytics" description="Indicators calculated from validated financing records, each with its formula, denominator and the records behind it." />
        <form method="get" className="flex flex-wrap items-end gap-3 bg-white border border-gray-200 rounded-lg p-4">
          <Pick name="country" label="Country" value="" options={countries.map((c) => [c.id, countryLabel(c)])} placeholder="Choose…" />
          <button className={btnSecondary}>Show</button>
        </form>
      </div>
    );
  }

  await requireFpPage("workspace.view", countryId);
  const country = countries.find((c) => c.id === countryId)!;
  const first = await loadAnalytics({ countryId, scope: "", period: "", currency: "", gapStage: "" });
  const scope = sp.scope && sp.scope in SCOPE_LABELS ? sp.scope : (first.scopes[0] ?? "");
  const period = sp.period && first.periods.includes(sp.period) ? sp.period : (first.periods.at(-1) ?? "");
  const currency = sp.currency && first.currencies.includes(sp.currency) ? sp.currency : "";
  const gapStage = sp.gap && STAGES.includes(sp.gap as never) ? sp.gap : "";
  const a = await loadAnalytics({ countryId, scope, period, currency, gapStage });
  const groups = [...new Set(a.results.map((r) => r.group))];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Financing analytics: ${countryLabel(country)}`}
        description="Each indicator shows its formula, the figures used and the records behind them. Where figures are missing or can't be compared, the indicator says so instead of showing a number."
      />
      <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6 items-end bg-white border border-gray-200 rounded-lg p-4">
        <Pick name="country" label="Country" value={countryId} options={countries.map((c) => [c.id, countryLabel(c)])} />
        <Pick name="scope" label="Scope" value={scope} options={Object.entries(SCOPE_LABELS).filter(([k]) => a.scopes.includes(k) || k === scope)} />
        <Pick name="period" label="Period" value={period} options={a.periods.map((p) => [p, p])} />
        <Pick name="currency" label="Currency" value={currency} options={a.currencies.map((c) => [c, `${c} (reported or explicitly converted)`])} placeholder="As reported" />
        <Pick name="gap" label="Count as confirmed financing" value={gapStage} options={Object.entries(STAGE_LABELS)} placeholder="Not chosen" />
        <button className={btnSecondary}>Update</button>
      </form>

      {a.periods.length === 0 ? (
        <Notice>
          No financing records for {countryLabel(country)} yet. Indicators appear once figures are recorded and validated in the{" "}
          <Link href={`${FP_BASE_PATH}/financing?country=${countryId}`} className="underline">
            financing database
          </Link>
          .
        </Notice>
      ) : (
        <>
          <p className="text-sm text-brand-muted">
            Showing {SCOPE_LABELS[scope]}, {period}, {currency ? `amounts in ${currency}` : "amounts in their reported currency"}.
            {a.pendingInSet > 0 && ` ${a.pendingInSet} record(s) for this selection await review and are not included.`}
          </p>
          {groups.map((g) => (
            <section key={g} className="space-y-3">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-brand-navy">{g}</h2>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {a.results
                  .filter((r) => r.group === g)
                  .map((r) => (
                    <ResultCard key={r.key} r={r.result} refs={a.refs} />
                  ))}
              </div>
            </section>
          ))}
          {!gapStage && (
            <Notice>
              Financing gap: choose which financing stage counts as confirmed financing. The gap compares the costed requirement with that stage only, so the choice is shown with the result.
              {!a.hasRequirements && " No costed requirements are recorded for this country yet."}
            </Notice>
          )}

          <Panel title="Financing by source">
            {a.composition.length === 0 ? (
              <p className="text-sm text-brand-muted">No validated records for this selection.</p>
            ) : (
              <div className="space-y-5">
                {a.composition.map((c) => (
                  <div key={c.stage}>
                    <p className="text-xs font-semibold text-brand-navy mb-1">{STAGE_LABELS[c.stage as keyof typeof STAGE_LABELS]}</p>
                    {c.result.status !== "OK" ? (
                      <p className="text-xs text-amber-900">
                        {displayValue(c.result)}. {c.result.problems.join(" ")}
                      </p>
                    ) : (
                      <Table head={["Source", "Type", `Amount (${c.result.currency})`, "Share", "Records"]}>
                        {c.parts.map((p) => (
                          <tr key={p.sourceId}>
                            <td className="px-4 py-2">{p.sourceName}</td>
                            <td className="px-4 py-2 text-xs text-brand-muted">{p.isDomestic ? "Government" : "Non-government"}</td>
                            <td className="px-4 py-2 text-right tabular-nums">{formatMoney(p.amount)}</td>
                            <td className="px-4 py-2 text-right tabular-nums">{p.sharePct}%</td>
                            <td className="px-4 py-2 text-xs">
                              <Refs ids={p.recordIds} refs={a.refs} />
                            </td>
                          </tr>
                        ))}
                      </Table>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel title={`Trend: ${SCOPE_LABELS[scope]}`}>
            <p className="text-xs text-brand-muted mb-3">Each cell adds validated records for one stage and period. Empty periods show “—”, never zero.</p>
            <Table head={["Stage", ...a.periods]}>
              {a.trends.map((t) => (
                <tr key={t.stage}>
                  <td className="px-4 py-2 whitespace-nowrap font-semibold text-brand-navy">{STAGE_LABELS[t.stage as keyof typeof STAGE_LABELS]}</td>
                  {t.points.map((p) => (
                    <td key={p.period} className="px-4 py-2 text-right tabular-nums text-xs" title={p.problems.join(" ")}>
                      {p.status === "OK" ? (
                        <Link href={`${FP_BASE_PATH}/financing?country=${countryId}&scope=${scope}&stage=${t.stage}&period=${encodeURIComponent(p.period)}&status=validated`} className="hover:underline">
                          {formatMoney(p.amount)}
                        </Link>
                      ) : p.status === "NOT_COMPARABLE" ? (
                        <span className="text-amber-800">Not comparable</span>
                      ) : (
                        <span className="text-brand-muted">—</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </Table>
            <p className="text-[11px] text-brand-muted mt-2">{a.trendCurrencies.length === 1 ? `Amounts in ${a.trendCurrencies[0]}.` : "Amounts in their reported currency; a period mixing currencies shows “Not comparable”. Choose a currency above to use recorded conversions."}</p>
          </Panel>
        </>
      )}
    </div>
  );
}
