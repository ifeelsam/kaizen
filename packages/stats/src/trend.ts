import { addDays } from './dates';

export interface Weighing {
  date: string;
  weightKg: number;
}
export interface TrendPoint {
  date: string;
  /** The day's weight (the mean if weighed more than once). */
  weightKg: number;
  trendKg: number;
}

/** How far the trend moves toward each new daily weight: a tenth. A single salty dinner moves a trend of 80 kg by 0.2 kg. */
const DAILY_ALPHA = 0.1;

const daysBetween = (a: string, b: string) => {
  let n = 0;
  for (let d = a; d < b; d = addDays(d, 1)) n += 1;
  return n;
};

/**
 * Smoothed weight: an exponential moving average, one point per day weighed. After a gap the new reading counts
 * for more (the weight really did have that long to move): alpha = 1 - (1 - 0.1) ^ days.
 */
export function trendWeight(weighings: Weighing[]): TrendPoint[] {
  const byDay = new Map<string, number[]>();
  for (const w of weighings) {
    if (!Number.isFinite(w.weightKg) || w.weightKg <= 0) continue;
    byDay.set(w.date, [...(byDay.get(w.date) ?? []), w.weightKg]);
  }
  const out: TrendPoint[] = [];
  for (const date of [...byDay.keys()].sort()) {
    const list = byDay.get(date)!;
    const weightKg = list.reduce((a, b) => a + b, 0) / list.length;
    const prev = out[out.length - 1];
    const trendKg = prev ? prev.trendKg + (1 - (1 - DAILY_ALPHA) ** daysBetween(prev.date, date)) * (weightKg - prev.trendKg) : weightKg;
    out.push({ date, weightKg, trendKg });
  }
  return out;
}
