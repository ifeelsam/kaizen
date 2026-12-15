import { describe, expect, it } from 'vitest';
import { exerciseHistory, type HistorySet } from './exercise-history';

const s = (sessionId: string, date: string, startedAt: number, weightKg: number, reps: number, isWarmup = false): HistorySet => ({ sessionId, date, startedAt, weightKg, reps, isWarmup });

describe('exerciseHistory', () => {
  it('is empty with no sets', () => {
    expect(exerciseHistory([])).toEqual({ sessions: [], best: null, change: null });
  });

  it('groups sets by session, newest session first, keeping set order within a session', () => {
    const h = exerciseHistory([s('a', '2026-11-27', 1, 30, 15), s('a', '2026-11-27', 1, 30, 14), s('b', '2026-12-04', 2, 35, 13), s('b', '2026-12-04', 2, 35, 12)]);
    expect(h.sessions.map((x) => x.sessionId)).toEqual(['b', 'a']);
    expect(h.sessions[1]!.sets).toEqual([{ weightKg: 30, reps: 15 }, { weightKg: 30, reps: 14 }]);
    expect(h.sessions[0]!.topWeightKg).toBe(35);
  });

  it('ignores warm-ups and sets with no reps', () => {
    const h = exerciseHistory([s('a', '2026-12-01', 1, 20, 10, true), s('a', '2026-12-01', 1, 40, 0), s('a', '2026-12-01', 1, 30, 8)]);
    expect(h.sessions[0]!.sets).toEqual([{ weightKg: 30, reps: 8 }]);
    expect(h.best).toMatchObject({ weightKg: 30, reps: 8 });
  });

  it('a session with only warm-ups does not appear', () => {
    expect(exerciseHistory([s('a', '2026-12-01', 1, 20, 10, true)]).sessions).toEqual([]);
  });

  it('best set is the heaviest, then the most reps at that weight, then the most recent', () => {
    const h = exerciseHistory([s('a', '2026-11-01', 1, 35, 12), s('b', '2026-11-08', 2, 35, 13), s('c', '2026-11-15', 3, 35, 13), s('d', '2026-11-22', 4, 30, 20)]);
    expect(h.best).toEqual({ weightKg: 35, reps: 13, date: '2026-11-15' });
  });

  it('a bodyweight exercise (0 kg) has a best set by reps', () => {
    const h = exerciseHistory([s('a', '2026-11-01', 1, 0, 12), s('b', '2026-11-08', 2, 0, 15)]);
    expect(h.best).toEqual({ weightKg: 0, reps: 15, date: '2026-11-08' });
  });

  it('change is the top weight of the latest session against the first, with the date it is measured from', () => {
    const h = exerciseHistory([s('a', '2026-11-16', 1, 25, 10), s('b', '2026-11-30', 2, 30, 10), s('c', '2026-12-04', 3, 35, 13)]);
    expect(h.change).toEqual({ sinceDate: '2026-11-16', kg: 10 });
  });

  it('change can be negative, and is null with fewer than two sessions', () => {
    expect(exerciseHistory([s('a', '2026-11-16', 1, 40, 10), s('b', '2026-12-04', 2, 35, 10)]).change).toEqual({ sinceDate: '2026-11-16', kg: -5 });
    expect(exerciseHistory([s('a', '2026-11-16', 1, 40, 10), s('a', '2026-11-16', 1, 45, 8)]).change).toBeNull();
  });

  it('orders sessions by when they started, not by their date, when two share a day', () => {
    const h = exerciseHistory([s('late', '2026-12-04', 200, 35, 10), s('early', '2026-12-04', 100, 30, 10)]);
    expect(h.sessions.map((x) => x.sessionId)).toEqual(['late', 'early']);
  });
});
