import { describe, expect, it } from 'vitest';
import { clock, currentPosition, nextPosition, restLeftMs, skipped, totals, volumeChange } from './cursor';
import type { SessionExercise } from './db';

const ex = (position: number, name: string, done: boolean[], kg = 50, reps = 10): SessionExercise => ({
  exerciseId: name, name, position, repMin: 8, repMax: 12, stepKg: 2.5, suggestion: { weightKg: kg, reps, kind: 'same' }, last: null,
  sets: done.map((d, i) => ({ id: `${name}${i}`, setIndex: i, weightKg: kg, reps, done: d })),
});

const list = [ex(0, 'A', [true, true, true]), ex(1, 'B', [true, false, false]), ex(2, 'C', [false, false]), ex(3, 'D', [false])];

describe('currentPosition', () => {
  it('is the first exercise with a set left', () => {
    expect(currentPosition(list, null)).toBe(1);
  });
  it('honours a chosen exercise while it still has sets left', () => {
    expect(currentPosition(list, 2)).toBe(2);
    expect(currentPosition(list, 3)).toBe(3);
  });
  it('falls back when the chosen exercise is finished', () => {
    expect(currentPosition(list, 0)).toBe(1);
  });
  it('is null when everything is done', () => {
    expect(currentPosition([ex(0, 'A', [true])], null)).toBeNull();
    expect(currentPosition([], null)).toBeNull();
  });
});

describe('nextPosition', () => {
  it('is the next exercise after this one that has a set left, wrapping round', () => {
    expect(nextPosition(list, 1)).toBe(2);
    expect(nextPosition(list, 3)).toBe(1);
  });
  it('is null when nothing else is left', () => {
    expect(nextPosition([ex(0, 'A', [false]), ex(1, 'B', [true])], 0)).toBeNull();
  });
});

describe('totals', () => {
  it('counts done sets and volume of the done sets only', () => {
    expect(totals(list)).toEqual({ done: 4, total: 9, volumeKg: 4 * 50 * 10 });
  });
  it('handles an empty workout', () => {
    expect(totals([])).toEqual({ done: 0, total: 0, volumeKg: 0 });
  });
});

describe('skipped', () => {
  it('lists exercises with sets left, with how many', () => {
    expect(skipped(list)).toEqual([{ name: 'B', left: 2, of: 3 }, { name: 'C', left: 2, of: 2 }, { name: 'D', left: 1, of: 1 }]);
  });
  it('is empty when everything was done', () => {
    expect(skipped([ex(0, 'A', [true, true])])).toEqual([]);
  });
});

describe('volumeChange', () => {
  it('is the whole-number percent change against last time', () => {
    expect(volumeChange(2000, 2160)).toBe(8);
    expect(volumeChange(2000, 1800)).toBe(-10);
  });
  it('has no answer without a previous session or with no volume to compare', () => {
    expect(volumeChange(null, 2000)).toBeNull();
    expect(volumeChange(0, 2000)).toBeNull();
  });
});

describe('restLeftMs', () => {
  it('counts down to the end time and stops at zero', () => {
    expect(restLeftMs({ endAt: 100_000, totalMs: 90_000 }, 40_000)).toBe(60_000);
    expect(restLeftMs({ endAt: 100_000, totalMs: 90_000 }, 120_000)).toBe(0);
    expect(restLeftMs(null, 5)).toBe(0);
  });
});

describe('clock', () => {
  it('formats m:ss, and h:mm:ss past an hour', () => {
    expect(clock(0)).toBe('0:00');
    expect(clock(61_000)).toBe('1:01');
    expect(clock(47 * 60_000 + 12_000)).toBe('47:12');
    expect(clock(3_725_000)).toBe('1:02:05');
    expect(clock(-5000)).toBe('0:00');
  });
  it('rounds to the nearest second', () => {
    expect(clock(1499)).toBe('0:01');
    expect(clock(1500)).toBe('0:02');
  });
});
