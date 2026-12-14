import { describe, expect, it } from 'vitest';
import { chartGeometry } from './chart';

const p = (date: string, weightKg: number, trendKg = weightKg) => ({ date, weightKg, trendKg });
const base = { width: 350, height: 170, padX: 12, padTop: 12, padBottom: 26 };

describe('chartGeometry', () => {
  it('is null with nothing to draw', () => {
    expect(chartGeometry({ ...base, points: [], target: null })).toBeNull();
  });

  it('spreads the days across the width and puts heavier weights higher', () => {
    const g = chartGeometry({ ...base, points: [p('2026-12-01', 82), p('2026-12-08', 80)], target: null })!;
    expect(g.trend[0]!.x).toBe(12);
    expect(g.trend[1]!.x).toBe(338);
    expect(g.trend[0]!.y).toBeLessThan(g.trend[1]!.y);
  });

  it('spaces points by the days between them, not by their order', () => {
    const g = chartGeometry({ ...base, points: [p('2026-12-01', 80), p('2026-12-02', 80), p('2026-12-11', 80)], target: null })!;
    const [a, b, c] = g.trend;
    expect((b!.x - a!.x) / (c!.x - b!.x)).toBeCloseTo(1 / 9, 5);
  });

  it('keeps every point inside the padding', () => {
    const g = chartGeometry({ ...base, points: [p('2026-12-01', 90), p('2026-12-05', 70), p('2026-12-09', 75)], target: null })!;
    for (const pt of [...g.trend, ...g.dots]) {
      expect(pt.y).toBeGreaterThanOrEqual(12);
      expect(pt.y).toBeLessThanOrEqual(170 - 26);
    }
  });

  it('draws a flat series in the middle instead of dividing by zero', () => {
    const g = chartGeometry({ ...base, points: [p('2026-12-01', 80), p('2026-12-08', 80)], target: null })!;
    expect(g.trend[0]!.y).toBe(g.trend[1]!.y);
    expect(Number.isFinite(g.trend[0]!.y)).toBe(true);
    expect(g.trend[0]!.y).toBeCloseTo((12 + 144) / 2, 5);
  });

  it('puts a single reading on the left edge', () => {
    const g = chartGeometry({ ...base, points: [p('2026-12-01', 80)], target: null })!;
    expect(g.trend).toHaveLength(1);
    expect(g.trend[0]!.x).toBe(12);
  });

  it('includes the target line in the scale and in the date range', () => {
    const g = chartGeometry({ ...base, points: [p('2026-12-01', 80), p('2026-12-08', 79.5)], target: { fromDate: '2026-12-01', fromKg: 80, toDate: '2026-12-15', toKg: 77 } })!;
    expect(g.target).not.toBeNull();
    expect(g.target!.x2).toBe(338);
    expect(g.trend[1]!.x).toBeCloseTo(12 + (338 - 12) / 2, 5); // day 7 of 14
    expect(g.target!.y2).toBeGreaterThan(g.trend[1]!.y); // 77 is lower on screen than 79.5
  });

  it('keeps raw readings as dots next to the smoothed trend line', () => {
    const g = chartGeometry({ ...base, points: [p('2026-12-01', 80, 80), p('2026-12-02', 82, 80.2)], target: null })!;
    expect(g.dots[1]!.y).toBeLessThan(g.trend[1]!.y);
  });

  it('labels the first and last dates and gives three weight ticks', () => {
    const g = chartGeometry({ ...base, points: [p('2026-12-01', 82), p('2026-12-08', 80)], target: null })!;
    expect([g.firstDate, g.lastDate]).toEqual(['2026-12-01', '2026-12-08']);
    expect(g.ticks).toHaveLength(3);
    expect(g.ticks[0]!.kg).toBeGreaterThan(g.ticks[2]!.kg);
  });
});
