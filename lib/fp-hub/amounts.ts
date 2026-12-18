/**
 * Amount entry rules. A figure is recorded exactly as the source prints it
 * ("2.5") together with the scale it states ("billions"); the full amount is
 * derived by exact decimal shifting, never floating-point maths. Nothing is
 * rounded and no scale is assumed.
 */

export const SCALES = { units: 0, thousands: 3, millions: 6, billions: 9 } as const;
export type Scale = keyof typeof SCALES;

export function isScale(v: string): v is Scale {
  return v in SCALES;
}

/**
 * Accepts "1,234.50", "1 234.5", "(1,000)" (accounting negative) or "-12".
 * Returns a plain decimal string, or null when it isn't a number. Ambiguous
 * forms such as "1.234.567" or "1,23" are rejected rather than guessed.
 */
export function normaliseAmount(input: string): string | null {
  let s = input.trim().replace(/[\s  ]/g, "");
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1);
  }
  if (s.startsWith("-")) {
    neg = !neg;
    s = s.slice(1);
  }
  if (!/^(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/.test(s)) return null;
  s = s.replace(/,/g, "").replace(/^0+(?=\d)/, "");
  return (neg && /[1-9]/.test(s) ? "-" : "") + s;
}

/** Multiplies a decimal string by 10^scale exactly. */
export function applyScale(amount: string, scale: Scale): string {
  const shift = SCALES[scale];
  const neg = amount.startsWith("-");
  const [whole, frac = ""] = (neg ? amount.slice(1) : amount).split(".");
  const digits = whole + frac.padEnd(shift, "0");
  const point = whole.length + shift;
  let w = digits.slice(0, point).replace(/^0+(?=\d)/, "");
  let f = digits.slice(point).replace(/0+$/, "");
  if (!w) w = "0";
  return `${neg ? "-" : ""}${w}${f ? `.${f}` : ""}`;
}
