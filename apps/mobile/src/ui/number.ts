/** Parses typed text, accepting a decimal comma. Null if it is not a finite number. */
export function parseNumber(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (t === '' || !/^-?\d*\.?\d*$/.test(t) || t === '.' || t === '-') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export const clampTo = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** One tap of + or -, rounded to `decimals` so 0.1 + 0.2 shows as 0.3. */
export function stepValue(value: number, dir: 1 | -1, step: number, min: number, max: number, decimals: number): number {
  const next = clampTo(value + dir * step, min, max);
  return Number(next.toFixed(decimals));
}
