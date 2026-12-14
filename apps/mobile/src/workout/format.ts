import type { SetResult } from '@fitness/stats';
import { fmtWeight, weightLabel, type Units } from '../units/convert';

/** 35 -> "35", 32.5 -> "32.5": no trailing zeros. */
export const fmtKg = (n: number) => String(Number(n.toFixed(2)));

/** "last 35 kg × 9", "last 25 kg × 6, 11" when the weight was the same, or "first time". */
export function lastLabel(last: SetResult[] | null, units: Units = 'metric'): string {
  if (!last || last.length === 0) return 'first time';
  const top = last[0]!;
  const same = last.every((s) => s.weightKg === top.weightKg);
  const w = `${fmtWeight(top.weightKg, units)} ${weightLabel(units)}`;
  return same ? `last ${w} × ${last.map((s) => s.reps).join(', ')}` : `last ${w} × ${top.reps}`;
}
