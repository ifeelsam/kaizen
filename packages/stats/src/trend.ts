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

const spanDays = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** Change in trend weight per week over the last `windowDays`. Null until there is at least a week of readings. */
export function trendRatePerWeek(points: TrendPoint[], windowDays = 28): number | null {
  const last = points[points.length - 1];
  if (!last) return null;
  const from = points.find((p) => spanDays(p.date, last.date) <= windowDays);
  if (!from) return null;
  const days = spanDays(from.date, last.date);
  return days < 7 ? null : ((last.trendKg - from.trendKg) / days) * 7;
}

/**
 * Where the trend is against the target pace line from the starting weight (positive behindKg = behind the line).
 * The line stops at the goal weight. Null for maintain or with no pace.
 */
export function paceStatus(a: { startKg: number; startDate: string; goal: 'lose' | 'maintain' | 'gain'; goalKg: number | null; paceKgPerWeek: number; trendKg: number; today: string }): { expectedKg: number; behindKg: number } | null {
  if (a.goal === 'maintain' || a.paceKgPerWeek <= 0) return null;
  const weeks = Math.max(0, spanDays(a.startDate, a.today)) / 7;
  const moved = a.paceKgPerWeek * weeks;
  const lose = a.goal === 'lose';
  let expected = lose ? a.startKg - moved : a.startKg + moved;
  if (a.goalKg !== null) expected = lose ? Math.max(expected, a.goalKg) : Math.min(expected, a.goalKg);
  return { expectedKg: expected, behindKg: lose ? a.trendKg - expected : expected - a.trendKg };
}
