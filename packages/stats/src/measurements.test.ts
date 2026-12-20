import { describe, expect, it } from 'vitest';
import { measurementTrends, type Measurement } from './measurements';

const m = (date: string, kind: Measurement['kind'], cm: number, at = Date.parse(`${date}T07:00:00Z`)): Measurement => ({ date, at, kind, cm });

describe('measurementTrends', () => {
  it('is empty with no measurements', () => {
    expect(measurementTrends([])).toEqual([]);
  });

  it('gives the latest value and the change since the first, whatever order rows arrive in', () => {
    const [waist] = measurementTrends([m('2026-12-15', 'waist', 84), m('2026-12-01', 'waist', 88), m('2026-12-08', 'waist', 86)]);
    expect(waist).toMatchObject({ kind: 'waist', latest: 84, date: '2026-12-15', change: -4 });
    expect(waist!.series.map((p) => p.cm)).toEqual([88, 86, 84]);
  });

  it('has no change to show from a single day', () => {
    expect(measurementTrends([m('2026-12-01', 'arm', 35)])[0]!.change).toBeNull();
  });

  it('keeps one value a day: the one taken last', () => {
    const [waist] = measurementTrends([m('2026-12-01', 'waist', 90, 2), m('2026-12-01', 'waist', 88, 1)]);
    expect(waist!.series).toEqual([{ date: '2026-12-01', cm: 90 }]);
    expect(waist!.change).toBeNull();
  });

  it('keeps kinds apart, in a fixed order', () => {
    const out = measurementTrends([m('2026-12-01', 'thigh', 55), m('2026-12-01', 'waist', 88), m('2026-12-01', 'chest', 100)]);
    expect(out.map((t) => t.kind)).toEqual(['waist', 'chest', 'thigh']);
  });

  it('ignores a kind it does not know (a newer app)', () => {
    expect(measurementTrends([m('2026-12-01', 'neck' as Measurement['kind'], 40)])).toEqual([]);
  });

  it('rounds away floating point noise in the change', () => {
    expect(measurementTrends([m('2026-12-01', 'arm', 35.2), m('2026-12-02', 'arm', 35.3)])[0]!.change).toBe(0.1);
  });
});
