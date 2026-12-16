import { describe, expect, it } from 'vitest';
import { addDays } from './dates';
import { adaptiveMaintenance, suggestTarget, MIN_LOGGED_DAYS, MIN_SPAN_DAYS } from './adaptive';
import type { TrendPoint } from './trend';

const START = '2026-11-01';
const day = (i: number) => addDays(START, i);

/** A trend that moves `kgPerWeek` from `startKg`, one point a day for `days` days. */
function trend(days: number, startKg: number, kgPerWeek: number): TrendPoint[] {
  return Array.from({ length: days }, (_, i) => {
    const kg = startKg + (kgPerWeek / 7) * i;
    return { date: day(i), weightKg: kg, trendKg: kg };
  });
}
const food = (days: number, kcal: number, skip: number[] = []) => Array.from({ length: days }, (_, i) => ({ date: day(i), kcal })).filter((_, i) => !skip.includes(i));

describe('adaptiveMaintenance', () => {
  it('weight steady: what you eat is what you burn', () => {
    const r = adaptiveMaintenance(trend(28, 80, 0), food(28, 2400));
    expect(r).toMatchObject({ kcal: 2400, loggedDays: 28 });
  });

  it('losing half a kilo a week on 2000 kcal: you burn about 550 more', () => {
    const r = adaptiveMaintenance(trend(28, 80, -0.5), food(28, 2000))!;
    expect(r.kcal).toBe(2550);
  });

  it('gaining: you burn less than you eat', () => {
    const r = adaptiveMaintenance(trend(28, 70, 0.25), food(28, 2800))!;
    expect(r.kcal).toBe(2530); // 2800 - 275 = 2525, to the nearest 10
  });

  it('is off until there are about three weeks of readings', () => {
    expect(MIN_SPAN_DAYS).toBe(21);
    expect(adaptiveMaintenance(trend(MIN_SPAN_DAYS, 80, 0), food(MIN_SPAN_DAYS, 2400))).toBeNull(); // 21 points span 20 days
    expect(adaptiveMaintenance(trend(MIN_SPAN_DAYS + 1, 80, 0), food(MIN_SPAN_DAYS + 1, 2400))).not.toBeNull();
    expect(adaptiveMaintenance([], food(30, 2400))).toBeNull();
  });

  it('is off without enough logged days, however long the weight history', () => {
    expect(MIN_LOGGED_DAYS).toBe(14);
    const skip = Array.from({ length: 28 - (MIN_LOGGED_DAYS - 1) }, (_, i) => i);
    expect(adaptiveMaintenance(trend(28, 80, 0), food(28, 2400, skip))).toBeNull();
    expect(adaptiveMaintenance(trend(28, 80, 0), food(28, 2400, skip.slice(1)))).not.toBeNull();
  });

  it('averages only the days you logged, not the gaps', () => {
    const r = adaptiveMaintenance(trend(28, 80, 0), food(28, 2400, [3, 9, 15]))!;
    expect(r.kcal).toBe(2400);
    expect(r.loggedDays).toBe(25);
  });

  it('a day with hardly anything logged is treated as not logged, not as a fast', () => {
    const f = food(28, 2400);
    f[5] = { date: day(5), kcal: 300 };
    const r = adaptiveMaintenance(trend(28, 80, 0), f)!;
    expect(r.kcal).toBe(2400);
    expect(r.loggedDays).toBe(27);
  });

  it('adds up several entries on the same day', () => {
    const f = Array.from({ length: 28 }, (_, i) => [{ date: day(i), kcal: 1200 }, { date: day(i), kcal: 1200 }]).flat();
    expect(adaptiveMaintenance(trend(28, 80, 0), f)!.kcal).toBe(2400);
  });

  it('only looks at the last 28 days, so an old change of habit stops counting', () => {
    const t = trend(60, 80, 0);
    const f = [...food(32, 3500), ...food(60, 2400).slice(32)].map((x, i) => ({ date: day(i), kcal: x.kcal }));
    const r = adaptiveMaintenance(t, f)!;
    expect(r.kcal).toBe(2400);
    expect(r.loggedDays).toBe(28);
  });

  it('ignores food logged outside the weight history, and unsorted input is fine', () => {
    const f = [...food(28, 2400), { date: day(-5), kcal: 9000 }, { date: day(40), kcal: 9000 }].reverse();
    expect(adaptiveMaintenance(trend(28, 80, 0), f)!.kcal).toBe(2400);
  });

  it('rounds to the nearest 10', () => {
    expect(adaptiveMaintenance(trend(28, 80, 0), food(28, 2403))!.kcal % 10).toBe(0);
  });
});

describe('suggestTarget', () => {
  const m = { kcal: 2550, loggedDays: 28, spanDays: 27 };

  it('works the target out from your real maintenance, with the pace you chose', () => {
    expect(suggestTarget({ maintenance: m, goal: 'lose', paceKgPerWeek: 0.5, sex: 'male', currentKcal: 2000 })).toBeNull(); // 2550 - 550 = 2000: no change
    expect(suggestTarget({ maintenance: m, goal: 'lose', paceKgPerWeek: 0.5, sex: 'male', currentKcal: 2300 })).toMatchObject({ kcal: 2000 });
  });

  it('does not nag over small differences', () => {
    expect(suggestTarget({ maintenance: m, goal: 'maintain', paceKgPerWeek: 0, sex: 'male', currentKcal: 2480 })).toBeNull();
    expect(suggestTarget({ maintenance: m, goal: 'maintain', paceKgPerWeek: 0, sex: 'male', currentKcal: 2450 })).toMatchObject({ kcal: 2550 }); // exactly 100 is worth showing
    expect(suggestTarget({ maintenance: m, goal: 'maintain', paceKgPerWeek: 0, sex: 'male', currentKcal: 2451 })).toBeNull();
  });

  it('has nothing to say without enough data', () => {
    expect(suggestTarget({ maintenance: null, goal: 'lose', paceKgPerWeek: 0.5, sex: 'male', currentKcal: 2000 })).toBeNull();
  });

  it('respects the safety floor', () => {
    const r = suggestTarget({ maintenance: { kcal: 1700, loggedDays: 20, spanDays: 25 }, goal: 'lose', paceKgPerWeek: 1, sex: 'female', currentKcal: 1500 })!;
    expect(r.kcal).toBe(1200);
    expect(r.clamped).toBe(true);
  });

  it('with no target yet, any suggestion is shown', () => {
    expect(suggestTarget({ maintenance: m, goal: 'maintain', paceKgPerWeek: 0, sex: 'male', currentKcal: null })).toMatchObject({ kcal: 2550 });
  });
});
