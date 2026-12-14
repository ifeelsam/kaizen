import { describe, expect, it } from 'vitest';
import { trendWeight } from './trend';

const w = (date: string, weightKg: number) => ({ date, weightKg });

describe('trendWeight', () => {
  it('starts at the first weigh-in', () => {
    expect(trendWeight([w('2026-12-01', 80)])).toEqual([{ date: '2026-12-01', weightKg: 80, trendKg: 80 }]);
  });

  it('stays put when the weight does', () => {
    const t = trendWeight([w('2026-12-01', 80), w('2026-12-02', 80), w('2026-12-03', 80)]);
    expect(t.map((p) => p.trendKg)).toEqual([80, 80, 80]);
  });

  it('moves a tenth of the way to a new daily weight', () => {
    const t = trendWeight([w('2026-12-01', 80), w('2026-12-02', 82)]);
    expect(t[1]!.trendKg).toBeCloseTo(80.2, 5);
  });

  it('one salty day barely moves it, and it drifts back', () => {
    const t = trendWeight([w('2026-12-01', 80), w('2026-12-02', 80), w('2026-12-03', 82.5), w('2026-12-04', 80), w('2026-12-05', 80)]);
    expect(t[2]!.trendKg).toBeLessThan(80.3);
    expect(t[4]!.trendKg).toBeLessThan(t[2]!.trendKg);
    expect(t[4]!.trendKg).toBeGreaterThan(80);
  });

  it('follows a real change over weeks', () => {
    const series = Array.from({ length: 28 }, (_, i) => w(`2026-12-${String(i + 1).padStart(2, '0')}`, 80 - i * 0.1));
    const t = trendWeight(series);
    expect(t[27]!.trendKg).toBeLessThan(79.2);
    expect(t[27]!.trendKg).toBeGreaterThan(77.3); // lags the raw 77.3
  });

  it('a gap lets a new reading count for more: after a week it moves about half way', () => {
    const t = trendWeight([w('2026-12-01', 80), w('2026-12-08', 78)]);
    expect(t[1]!.trendKg).toBeCloseTo(80 + (78 - 80) * (1 - 0.9 ** 7), 5);
    expect(t[1]!.trendKg).toBeLessThan(79.1);
  });

  it('averages several weigh-ins on one day, in any order', () => {
    const t = trendWeight([w('2026-12-02', 81), w('2026-12-01', 80), w('2026-12-02', 83)]);
    expect(t.map((p) => p.date)).toEqual(['2026-12-01', '2026-12-02']);
    expect(t[1]!.weightKg).toBe(82);
  });

  it('ignores readings that are not a real weight', () => {
    const t = trendWeight([w('2026-12-01', 80), w('2026-12-02', Number.NaN), w('2026-12-03', 0), w('2026-12-04', -5)]);
    expect(t).toHaveLength(1);
  });

  it('is empty for no weigh-ins', () => {
    expect(trendWeight([])).toEqual([]);
  });

  it('works across a month and year end', () => {
    const t = trendWeight([w('2026-12-31', 80), w('2027-01-01', 80)]);
    expect(t[1]!.trendKg).toBe(80);
  });
});

import { paceStatus, trendRatePerWeek } from './trend';

const pt = (date: string, trendKg: number) => ({ date, weightKg: trendKg, trendKg });

describe('trendRatePerWeek', () => {
  it('is the change in trend per week over the recent span', () => {
    expect(trendRatePerWeek([pt('2026-12-01', 80), pt('2026-12-15', 79)])).toBeCloseTo(-0.5, 5);
  });
  it('is null with one point or under a week of data: too early to say', () => {
    expect(trendRatePerWeek([])).toBeNull();
    expect(trendRatePerWeek([pt('2026-12-01', 80)])).toBeNull();
    expect(trendRatePerWeek([pt('2026-12-01', 80), pt('2026-12-06', 79)])).toBeNull();
  });
  it('only looks at the last 28 days', () => {
    const r = trendRatePerWeek([pt('2026-10-01', 90), pt('2026-11-17', 80), pt('2026-12-15', 78)]);
    expect(r).toBeCloseTo(-0.5, 5); // 80 -> 78 over 28 days, not the long fall before
  });
  it('is positive when gaining', () => {
    expect(trendRatePerWeek([pt('2026-12-01', 70), pt('2026-12-15', 71)])).toBeCloseTo(0.5, 5);
  });
});

describe('paceStatus', () => {
  const base = { startKg: 80, startDate: '2026-12-01', paceKgPerWeek: 0.5, today: '2026-12-15' };
  it('says how far behind a lose target the trend is (positive = behind)', () => {
    const s = paceStatus({ ...base, goal: 'lose', goalKg: 70, trendKg: 79.5 })!;
    expect(s.expectedKg).toBeCloseTo(79, 5); // 2 weeks at 0.5
    expect(s.behindKg).toBeCloseTo(0.5, 5);
  });
  it('is negative when ahead of it', () => {
    expect(paceStatus({ ...base, goal: 'lose', goalKg: 70, trendKg: 78.4 })!.behindKg).toBeCloseTo(-0.6, 5);
  });
  it('works for gaining: behind means lighter than the line', () => {
    const s = paceStatus({ startKg: 70, startDate: '2026-12-01', paceKgPerWeek: 0.25, today: '2026-12-15', goal: 'gain', goalKg: 75, trendKg: 70.2 })!;
    expect(s.expectedKg).toBeCloseTo(70.5, 5);
    expect(s.behindKg).toBeCloseTo(0.3, 5);
  });
  it('the line stops at the goal weight', () => {
    expect(paceStatus({ ...base, goal: 'lose', goalKg: 79.5, trendKg: 79.5 })!.expectedKg).toBe(79.5);
  });
  it('has no line to compare with for maintain, or with no pace', () => {
    expect(paceStatus({ ...base, goal: 'maintain', goalKg: null, trendKg: 80 })).toBeNull();
    expect(paceStatus({ ...base, goal: 'lose', goalKg: 70, paceKgPerWeek: 0, trendKg: 80 })).toBeNull();
  });
  it('is on the start weight on the first day', () => {
    expect(paceStatus({ ...base, today: '2026-12-01', goal: 'lose', goalKg: 70, trendKg: 80 })!.behindKg).toBe(0);
  });
});
