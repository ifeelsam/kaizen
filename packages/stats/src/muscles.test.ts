import { describe, expect, it } from 'vitest';
import { topMuscleShares, weightedSets } from './muscles';

describe('weightedSets', () => {
  it('counts a set fully for its primary muscles and half for its secondary muscles', () => {
    const m = weightedSets([{ sets: 3, primary: ['chest'], secondary: ['triceps', 'shoulders'] }]);
    expect(m).toEqual({ chest: 3, triceps: 1.5, shoulders: 1.5 });
  });

  it('adds up across exercises', () => {
    const m = weightedSets([
      { sets: 3, primary: ['chest'], secondary: ['triceps'] },
      { sets: 2, primary: ['triceps'], secondary: [] },
    ]);
    expect(m).toEqual({ chest: 3, triceps: 3.5 });
  });

  it('is empty for no exercises, and ignores exercises with no sets', () => {
    expect(weightedSets([])).toEqual({});
    expect(weightedSets([{ sets: 0, primary: ['chest'], secondary: [] }])).toEqual({});
  });
});

describe('topMuscleShares', () => {
  it('returns the biggest muscles as whole percentages of all the work, largest first', () => {
    const top = topMuscleShares({ chest: 6, triceps: 3, shoulders: 3 }, 2);
    expect(top).toEqual([{ muscle: 'chest', pct: 50 }, { muscle: 'shoulders', pct: 25 }]); // tie broken by name
  });

  it('shares are of the whole day, not of the shown few', () => {
    expect(topMuscleShares({ a: 1, b: 1, c: 1, d: 1 }, 1)).toEqual([{ muscle: 'a', pct: 25 }]);
  });

  it('is empty when there is no work', () => {
    expect(topMuscleShares({}, 3)).toEqual([]);
  });
});
