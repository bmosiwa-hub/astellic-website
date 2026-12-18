/**
 * Builds the structured value of an evidence entry from form fields. Shared by
 * manual entry and by reviewers' amendments, so both follow the same rules:
 * amounts as printed with their stated scale, nothing assumed, missing = null.
 */
import { applyScale, isScale, normaliseAmount } from "./amounts";
import { FIGURE_KINDS, SCOPE_LABELS, STAGE_LABELS } from "./constants";

export type EvidenceValue = Record<string, string | null>;

const str = (f: FormData, k: string, max: number) => String(f.get(k) ?? "").trim().slice(0, max);
const opt = (f: FormData, k: string, max: number) => str(f, k, max) || null;

export function readValue(f: FormData, kind: string, text: string): { value: EvidenceValue } | { error: string } {
  const value: EvidenceValue = {};
  if (FIGURE_KINDS.includes(kind)) {
    const raw = str(f, "amount", 60);
    const scale = str(f, "scale", 20) || "units";
    const currency = str(f, "currency", 20).toUpperCase();
    const stage = str(f, "stage", 40);
    const scope = str(f, "scope", 40);
    let amount: string | null = null;
    let asReported: string | null = null;
    if (raw) {
      asReported = normaliseAmount(raw);
      if (asReported === null) return { error: `“${raw}” isn't a number we can read unambiguously. Enter it as printed, e.g. 1,234.5 or (250).` };
      if (!isScale(scale)) return { error: "Choose the scale stated in the source." };
      amount = applyScale(asReported, scale);
    }
    if (currency && !/^[A-Z]{3}$/.test(currency)) return { error: "Currency must be a 3-letter code (e.g. MWK, USD) or left empty if the source doesn't say." };
    if (stage && !(stage in STAGE_LABELS)) return { error: "Choose a financing stage, or leave it empty if the source doesn't say." };
    if (scope && !(scope in SCOPE_LABELS)) return { error: "Choose a scope, or leave it empty." };
    Object.assign(value, {
      amount,
      amountAsReported: asReported,
      scale: raw ? scale : null,
      currency: currency || null,
      stage: stage || null,
      scope: scope || null,
      period: opt(f, "period", 100),
      source: opt(f, "fundingSource", 200),
      agent: opt(f, "agent", 200),
    });
  } else if (kind === "INDICATOR_VALUE") {
    Object.assign(value, { value: opt(f, "indicatorValue", 60), unit: opt(f, "unit", 40), population: opt(f, "population", 200), period: opt(f, "period", 100) });
  }
  value.text = text;
  return { value };
}
