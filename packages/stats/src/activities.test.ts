import { describe, expect, it } from 'vitest';
import { mergeDuplicateActivities, type OutsideActivity } from './activities';

const MIN = 60_000;
const T = Date.UTC(2026, 11, 15, 8, 0);
const a = (id: string, startMin: number, lenMin: number, kind = 'walking', title: string | null = null): OutsideActivity => ({ id, kind, title, startedAt: T + startMin * MIN, endedAt: T + (startMin + lenMin) * MIN });
const ids = (xs: OutsideActivity[]) => xs.map((x) => x.id);

describe('mergeDuplicateActivities', () => {
  it('is empty with nothing, and leaves a single activity alone', () => {
    expect(mergeDuplicateActivities([])).toEqual([]);
    expect(ids(mergeDuplicateActivities([a('w', 0, 8)]))).toEqual(['w']);
  });

  it('merges the same walk reported twice (two apps, or two sources)', () => {
    expect(ids(mergeDuplicateActivities([a('first', 55, 8), a('second', 55, 8), a('lunch', 190, 9), a('lunch2', 190, 9)]))).toHaveLength(2);
  });

  it('merges when the times are a little different but the walk is clearly the same one', () => {
    expect(ids(mergeDuplicateActivities([a('x', 0, 10), a('y', 1, 10)]))).toHaveLength(1); // 9 of 10 minutes shared
  });

  it('keeps both when they overlap by 80% or less of the shorter one', () => {
    expect(mergeDuplicateActivities([a('x', 0, 10), a('y', 2, 10)])).toHaveLength(2); // exactly 80%: not more than 80%
    expect(mergeDuplicateActivities([a('x', 0, 10), a('y', 5, 10)])).toHaveLength(2);
  });

  it('a short activity inside a long one is a duplicate of it', () => {
    expect(ids(mergeDuplicateActivities([a('long', 0, 60), a('short', 10, 20)]))).toEqual(['long']);
  });

  it('never merges different kinds, even at the same time', () => {
    expect(mergeDuplicateActivities([a('walk', 0, 30, 'walking'), a('run', 0, 30, 'running')])).toHaveLength(2);
  });

  it('two separate walks back to back are both kept', () => {
    expect(mergeDuplicateActivities([a('x', 0, 10), a('y', 10, 10)])).toHaveLength(2);
  });

  it('keeps the one with more detail: a title beats none, then the longer one, then the earlier id', () => {
    expect(ids(mergeDuplicateActivities([a('plain', 0, 10), a('named', 0, 10, 'walking', 'Morning walk')]))).toEqual(['named']);
    expect(ids(mergeDuplicateActivities([a('named', 0, 10, 'walking', 'Morning walk'), a('plain', 0, 10)]))).toEqual(['named']);
    expect(ids(mergeDuplicateActivities([a('short', 0, 10), a('longer', 0, 11)]))).toEqual(['longer']);
    expect(ids(mergeDuplicateActivities([a('b', 0, 10), a('a', 0, 10)]))).toEqual(['a']);
    expect(ids(mergeDuplicateActivities([a('a', 0, 10), a('b', 0, 10)]))).toEqual(['a']); // the same whichever order they arrive in
  });

  it('a blank title counts as no title', () => {
    expect(ids(mergeDuplicateActivities([a('blank', 0, 10, 'walking', '  '), a('named', 0, 10, 'walking', 'Hike')]))).toEqual(['named']);
  });

  it('three copies of one walk become one', () => {
    expect(mergeDuplicateActivities([a('1', 0, 10), a('2', 0, 10), a('3', 0, 10)])).toHaveLength(1);
  });

  it('returns what is left in time order, and does not change what it was given', () => {
    const input = [a('late', 100, 10), a('early', 0, 10), a('early-dup', 0, 10)];
    const copy = JSON.stringify(input);
    expect(ids(mergeDuplicateActivities(input))).toEqual(['early', 'late']);
    expect(mergeDuplicateActivities(input).map((x) => x.startedAt)).toEqual([T, T + 100 * MIN]);
    expect(JSON.stringify(input)).toBe(copy);
  });

  it('copes with an activity with no length', () => {
    expect(mergeDuplicateActivities([a('blip', 5, 0), a('walk', 0, 30)])).toHaveLength(2); // no minutes in common to measure: kept
    expect(mergeDuplicateActivities([a('blip', 5, 0), a('blip2', 5, 0)])).toHaveLength(1); // the same instant twice: one
  });
});
