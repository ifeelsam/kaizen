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
