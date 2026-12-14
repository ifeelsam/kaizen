import { describe, expect, it } from 'vitest';
import { epley, newRecords, personalRecords, type LoggedSet } from './records';

let n = 0;
const s = (exerciseId: string, weightKg: number, reps: number, date = '2026-12-01', extra: Partial<LoggedSet> = {}): LoggedSet => ({ id: `s${n++}`, exerciseId, date, weightKg, reps, isWarmup: false, ...extra });

describe('epley', () => {
  it('estimates a one-rep max: w x (1 + reps / 30), and one rep is the weight itself', () => {
    expect(epley(60, 10)).toBe(80);
    expect(epley(100, 1)).toBe(100);
    expect(epley(50, 0)).toBe(0);
  });
});

describe('personalRecords', () => {
  it('finds the heaviest set, preferring more reps at the same weight', () => {
    const r = personalRecords([s('bench', 60, 8), s('bench', 70, 5), s('bench', 70, 6, '2026-12-05')]).get('bench')!;
    expect(r.heaviest).toEqual({ weightKg: 70, reps: 6, date: '2026-12-05' });
  });

  it('finds the most reps at each weight', () => {
    const r = personalRecords([s('bench', 60, 8), s('bench', 60, 10, '2026-12-03'), s('bench', 70, 5)]).get('bench')!;
    expect(r.repsAtWeight.get(60)).toEqual({ reps: 10, date: '2026-12-03' });
    expect(r.repsAtWeight.get(70)).toEqual({ reps: 5, date: '2026-12-01' });
  });

  it('estimates a one-rep max from sets of 12 reps or fewer only', () => {
    const r = personalRecords([s('row', 40, 15), s('row', 50, 10)]).get('row')!;
    expect(r.e1rm!.value).toBeCloseTo(66.67, 1);
    expect(r.e1rm).toMatchObject({ weightKg: 50, reps: 10 });
    expect(personalRecords([s('row', 40, 15)]).get('row')!.e1rm).toBeNull();
  });

  it('ignores warm-ups and sets that were not done (reps 0)', () => {
    const r = personalRecords([s('squat', 100, 5, '2026-12-01', { isWarmup: true }), s('squat', 120, 0), s('squat', 80, 5)]).get('squat')!;
    expect(r.heaviest).toMatchObject({ weightKg: 80 });
  });

  it('a bodyweight exercise has most reps at 0 kg but no heaviest set or one-rep max', () => {
    const r = personalRecords([s('pullup', 0, 8), s('pullup', 0, 10)]).get('pullup')!;
    expect(r.repsAtWeight.get(0)!.reps).toBe(10);
    expect(r.heaviest).toBeNull();
    expect(r.e1rm).toBeNull();
  });

  it('keeps exercises apart', () => {
    const m = personalRecords([s('a', 10, 10), s('b', 20, 5)]);
    expect([...m.keys()].sort()).toEqual(['a', 'b']);
  });
});

describe('newRecords', () => {
  const history = [s('pull', 30, 12, '2026-11-24'), s('pull', 30, 12, '2026-11-24'), s('rear', 35, 13, '2026-11-24')];

  it('reports a heavier set as a heaviest-set record, with the change', () => {
    const r = newRecords(history, [s('pull', 35, 10, '2026-12-01')]);
    expect(r).toEqual([{ exerciseId: 'pull', kind: 'heaviest', weightKg: 35, reps: 10, change: 5 }]);
  });

  it('reports more reps at the same weight as a reps record', () => {
    const r = newRecords(history, [s('rear', 35, 14, '2026-12-01')]);
    expect(r).toEqual([{ exerciseId: 'rear', kind: 'reps', weightKg: 35, reps: 14, change: 1 }]);
  });

  it('reports one record per exercise, the heaviest one first, even if reps also improved', () => {
    const r = newRecords(history, [s('pull', 35, 10), s('pull', 30, 14)]);
    expect(r.length).toBe(1);
    expect(r[0]!.kind).toBe('heaviest');
  });

  it('reports a higher estimated one-rep max when neither weight nor reps-at-weight beat the best', () => {
    const r = newRecords([s('press', 60, 5, '2026-11-24')], [s('press', 55, 10, '2026-12-01')]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ exerciseId: 'press', kind: 'e1rm', weightKg: 55, reps: 10 });
    expect(r[0]!.change).toBeCloseTo(73.33 - 70, 1);
  });

  it('the first time you do an exercise there is nothing to beat, so no record', () => {
    expect(newRecords(history, [s('curl', 20, 10)])).toEqual([]);
  });

  it('matching your best is not a record', () => {
    expect(newRecords(history, [s('pull', 30, 12)])).toEqual([]);
    expect(newRecords(history, [s('pull', 25, 12)])).toEqual([]);
  });

  it('a first set at a weight you have never used is not a reps record, and a lighter weight with fewer reps is nothing', () => {
    expect(newRecords([s('pull', 30, 12)], [s('pull', 20, 15)])).toEqual([]);
  });

  it('ignores warm-ups in the session', () => {
    expect(newRecords(history, [s('pull', 60, 5, '2026-12-01', { isWarmup: true })])).toEqual([]);
  });

  it('a deleted set changes what is a record: with the heavy set gone, a lighter lift now is one', () => {
    const heavy = s('bench', 80, 5, '2026-11-20');
    const light = s('bench', 60, 8, '2026-11-24');
    const session = [s('bench', 70, 5, '2026-12-01')];
    expect(newRecords([heavy, light], session)).toEqual([]); // 70 does not beat 80
    expect(newRecords([light], session)).toEqual([{ exerciseId: 'bench', kind: 'heaviest', weightKg: 70, reps: 5, change: 10 }]); // heavy set deleted
  });

  it('a set edited a week later recomputes: raising an old set takes the record away from today', () => {
    const old = s('bench', 60, 8, '2026-11-20');
    const session = [s('bench', 65, 5, '2026-12-01')];
    expect(newRecords([old], session)).toHaveLength(1);
    expect(newRecords([{ ...old, weightKg: 67.5 }], session)).toEqual([]); // old set corrected upward
  });

  it('lists exercises in the order they were done', () => {
    const r = newRecords([s('a', 10, 10), s('b', 10, 10)], [s('b', 15, 10), s('a', 15, 10)]);
    expect(r.map((x) => x.exerciseId)).toEqual(['b', 'a']);
  });

  it('works with decimal weights without float noise', () => {
    const r = newRecords([s('a', 62.5, 8)], [s('a', 65, 8)]);
    expect(r[0]!.change).toBe(2.5);
  });
});
