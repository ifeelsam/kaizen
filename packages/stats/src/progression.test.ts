import { describe, expect, it } from 'vitest';
import { suggestNext } from './progression';

const range = { repMin: 8, repMax: 12 };

describe('suggestNext', () => {
  it('has no weight to suggest the first time, and starts at the bottom of the range', () => {
    expect(suggestNext(null, range, 2.5)).toEqual({ weightKg: 0, reps: 8, kind: 'first' });
    expect(suggestNext([], range, 2.5)).toEqual({ weightKg: 0, reps: 8, kind: 'first' });
  });

  it('adds the step and restarts the range when every set reached the top', () => {
    const last = [{ weightKg: 30, reps: 12 }, { weightKg: 30, reps: 12 }, { weightKg: 30, reps: 12 }];
    expect(suggestNext(last, range, 2.5)).toEqual({ weightKg: 32.5, reps: 8, kind: 'up' });
    expect(suggestNext(last, range, 5).weightKg).toBe(35);
  });

  it('beating the top of the range counts as reaching it', () => {
    expect(suggestNext([{ weightKg: 30, reps: 14 }, { weightKg: 30, reps: 12 }], range, 2.5).kind).toBe('up');
  });

  it('keeps the weight and aims one rep above the weakest set when the top was missed', () => {
    const last = [{ weightKg: 35, reps: 10 }, { weightKg: 35, reps: 9 }, { weightKg: 35, reps: 8 }];
    expect(suggestNext(last, range, 2.5)).toEqual({ weightKg: 35, reps: 9, kind: 'same' });
  });

  it('never aims above the top of the range or below the bottom', () => {
    expect(suggestNext([{ weightKg: 35, reps: 12 }, { weightKg: 35, reps: 11 }], range, 2.5).reps).toBe(12);
    expect(suggestNext([{ weightKg: 35, reps: 8 }, { weightKg: 35, reps: 8 }], range, 2.5).reps).toBe(9);
  });

  it('goes lighter when the first set fell short of the bottom of the range', () => {
    const last = [{ weightKg: 25, reps: 6 }, { weightKg: 25, reps: 11 }];
    expect(suggestNext(last, { repMin: 10, repMax: 15 }, 2.5)).toEqual({ weightKg: 22.5, reps: 10, kind: 'down' });
  });

  it('does not go lighter than nothing', () => {
    expect(suggestNext([{ weightKg: 1, reps: 3 }], range, 2.5)).toEqual({ weightKg: 0, reps: 8, kind: 'down' });
  });

  it('works from a single set', () => {
    expect(suggestNext([{ weightKg: 50, reps: 12 }], range, 2.5).kind).toBe('up');
  });

  it('does not invent a weight for a bodyweight exercise: it keeps asking for the top reps', () => {
    expect(suggestNext([{ weightKg: 0, reps: 12 }, { weightKg: 0, reps: 12 }], range, 2.5)).toEqual({ weightKg: 0, reps: 12, kind: 'same' });
  });
});
