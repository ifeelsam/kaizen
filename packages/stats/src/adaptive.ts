// Adaptive maintenance calories: what you really burn, worked out from what you ate and how your trend weight moved.
// Pure maths over the logs. The result is never stored; the app shows it and may suggest a new target.

import { dailyKcalTarget, type Goal, type Sex } from './targets';
import type { TrendPoint } from './trend';

/** About three weeks of weight readings, and enough logged days inside them, before the number can be trusted. */
export const MIN_SPAN_DAYS = 21;
export const MIN_LOGGED_DAYS = 14;
/** Only the most recent days count, so a change of habit shows up within a few weeks. */
const WINDOW_DAYS = 28;
/** A day with less than this logged is a day you did not finish logging, not a day you ate nothing. */
const MIN_DAY_KCAL = 800;
const KCAL_PER_KG = 7700;
/** A suggested target must differ from the current one by at least this much to be worth showing. */
const MIN_CHANGE_KCAL = 100;

const spanDays = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const round10 = (n: number) => Math.round(n / 10) * 10;

export interface FoodDay {
  date: string;
  kcal: number;
}
export interface AdaptiveMaintenance {
  kcal: number;
  /** Days of food that went into the average. */
  loggedDays: number;
  /** Days between the first and last trend point used. */
  spanDays: number;
}

/**
 * maintenance = average daily intake - (change in trend weight x 7700 / days). Losing weight on 2000 kcal means you burn more
 * than 2000. Null until there are about three weeks of weight readings and two weeks of logged food inside them.
 */
export function adaptiveMaintenance(trend: TrendPoint[], food: FoodDay[]): AdaptiveMaintenance | null {
  const pts = [...trend].sort((a, b) => (a.date < b.date ? -1 : 1));
  const last = pts[pts.length - 1];
  if (!last) return null;
  const inWindow = pts.filter((p) => spanDays(p.date, last.date) < WINDOW_DAYS);
  const first = inWindow[0]!;
  const span = spanDays(first.date, last.date);
  if (span < MIN_SPAN_DAYS) return null;

  const perDay = new Map<string, number>();
  for (const f of food) {
    if (f.date < first.date || f.date > last.date) continue;
    perDay.set(f.date, (perDay.get(f.date) ?? 0) + f.kcal);
  }
  const eaten = [...perDay.values()].filter((k) => k >= MIN_DAY_KCAL);
  if (eaten.length < MIN_LOGGED_DAYS) return null;

  const avgIntake = eaten.reduce((a, b) => a + b, 0) / eaten.length;
  const kgPerDay = (last.trendKg - first.trendKg) / span;
  return { kcal: round10(avgIntake - kgPerDay * KCAL_PER_KG), loggedDays: eaten.length, spanDays: span };
}

export interface TargetSuggestion {
  kcal: number;
  /** True when the safety floor limited the deficit. */
  clamped: boolean;
}

/** A new calorie target from real maintenance and the pace you chose, or null when there is no data or it is close to what you have. */
export function suggestTarget(a: { maintenance: AdaptiveMaintenance | null; goal: Goal; paceKgPerWeek: number; sex: Sex; currentKcal: number | null }): TargetSuggestion | null {
  if (!a.maintenance) return null;
  const t = dailyKcalTarget({ maintenance: a.maintenance.kcal, goal: a.goal, paceKgPerWeek: a.paceKgPerWeek, sex: a.sex });
  if (a.currentKcal !== null && Math.abs(t.kcal - a.currentKcal) < MIN_CHANGE_KCAL) return null;
  return { kcal: t.kcal, clamped: t.clamped };
}
