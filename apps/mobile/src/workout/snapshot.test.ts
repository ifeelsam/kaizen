import { describe, expect, it } from 'vitest';
import type { Rest, SessionData, SessionExercise } from './db';
import { STALE_AFTER_MS, activeSnapshot, elapsedAt, isStale, restLeftAt } from './snapshot';

const NOW = 1_800_000_000_000;
const MIN = 60_000;

function ex(position: number, name: string, sets: { done: boolean; kg?: number; reps?: number }[]): SessionExercise {
  return {
    exerciseId: `id-${position}`,
    name,
    position,
    repMin: 8,
    repMax: 12,
    stepKg: 2.5,
    suggestion: { kind: 'first', weightKg: 0, reps: 8 } as SessionExercise['suggestion'],
    last: null,
    sets: sets.map((s, i) => ({ id: `s-${position}-${i}`, setIndex: i, weightKg: s.kg ?? 50, reps: s.reps ?? 8, done: s.done })),
  };
}

function session(exercises: SessionExercise[], over: Partial<SessionData> = {}): SessionData {
  return { id: 'sess', date: '2026-12-15', name: 'Legs', programDayId: 'day-1', startedAt: NOW - 7 * MIN, endedAt: null, status: 'active', exercises, ...over };
}

describe('activeSnapshot', () => {
  it('describes a workout that has just started', () => {
    const s = activeSnapshot(session([ex(0, 'Squat', [{ done: false }, { done: false }, { done: false }]), ex(1, 'RDL', [{ done: false }])]), null, NOW);
    expect(s).toMatchObject({ id: 'sess', name: 'Legs', exerciseNumber: 1, exerciseCount: 2, currentExerciseName: 'Squat', setNumber: 1, setCount: 3, setsDone: 0, setsTotal: 4, rest: null });
    expect(s.elapsedMs).toBe(7 * MIN);
    expect(s.segments).toEqual([0, 0]);
  });

  it('moves on to the next exercise once one is finished, and shows each exercise as a fraction done', () => {
    const s = activeSnapshot(
      session([ex(0, 'Squat', [{ done: true }, { done: true }]), ex(1, 'RDL', [{ done: true }, { done: false }, { done: false }, { done: false }]), ex(2, 'Calf', [{ done: false }])]),
      null,
      NOW,
    );
    expect(s).toMatchObject({ exerciseNumber: 2, currentExerciseName: 'RDL', setNumber: 2, setCount: 4, setsDone: 3, setsTotal: 7 });
    expect(s.segments).toEqual([1, 0.25, 0]);
  });

  it('works on the first exercise with sets left, even if an earlier one was skipped', () => {
    const s = activeSnapshot(session([ex(0, 'A', [{ done: false }]), ex(1, 'B', [{ done: true }])]), null, NOW);
    expect(s.currentExerciseName).toBe('A');
  });

  it('with every set done it stays on the last exercise', () => {
    const s = activeSnapshot(session([ex(0, 'A', [{ done: true }]), ex(1, 'B', [{ done: true }, { done: true }])]), null, NOW);
    expect(s).toMatchObject({ exerciseNumber: 2, currentExerciseName: 'B', setNumber: 2, setCount: 2, setsDone: 3, setsTotal: 3 });
  });

  it('while resting, counts down and says what comes next, carrying the weight you just lifted', () => {
    const rest: Rest = { endAt: NOW + 48_000, totalMs: 90_000 };
    const s = activeSnapshot(session([ex(0, 'RDL', [{ done: true, kg: 60, reps: 8 }, { done: false, kg: 50, reps: 6 }, { done: false, kg: 50, reps: 6 }])]), rest, NOW);
    expect(s.rest).toEqual({ endAt: NOW + 48_000, leftMs: 48_000, totalMs: 90_000 });
    expect(s.next).toEqual({ setNumber: 2, weightKg: 60, reps: 8 });
  });

  it('before any set is logged, what comes next is the plan', () => {
    const s = activeSnapshot(session([ex(0, 'RDL', [{ done: false, kg: 50, reps: 6 }])]), { endAt: NOW + 10_000, totalMs: 90_000 }, NOW);
    expect(s.next).toEqual({ setNumber: 1, weightKg: 50, reps: 6 });
  });

  it('a rest that has run out is no rest', () => {
    const ex1 = [ex(0, 'A', [{ done: false }])];
    expect(activeSnapshot(session(ex1), { endAt: NOW - 1, totalMs: 90_000 }, NOW).rest).toBeNull();
    expect(activeSnapshot(session(ex1), { endAt: NOW, totalMs: 90_000 }, NOW).rest).toBeNull();
  });

  it('a reopened workout keeps its original length', () => {
    const s = activeSnapshot(session([ex(0, 'A', [{ done: true }])], { startedAt: NOW - 3 * 3600_000, endedAt: NOW - 3 * 3600_000 + 42 * MIN }), null, NOW);
    expect(s.elapsedMs).toBe(42 * MIN);
  });

  it('copes with a workout that has no exercises', () => {
    const s = activeSnapshot(session([]), null, NOW);
    expect(s).toMatchObject({ exerciseNumber: 0, exerciseCount: 0, currentExerciseId: null, setNumber: 0, setCount: 0, segments: [] });
  });

  it('a clock that is slightly behind never gives a negative time', () => {
    expect(activeSnapshot(session([ex(0, 'A', [{ done: false }])], { startedAt: NOW + 5000 }), null, NOW).elapsedMs).toBe(0);
  });
});

describe('isStale', () => {
  it('is true only after more than three hours with nothing logged', () => {
    expect(STALE_AFTER_MS).toBe(3 * 3600_000);
    expect(isStale(NOW - 3 * 3600_000, NOW)).toBe(false); // exactly three hours
    expect(isStale(NOW - 3 * 3600_000 - 1, NOW)).toBe(true);
    expect(isStale(NOW - 10 * MIN, NOW)).toBe(false);
    expect(isStale(NOW + MIN, NOW)).toBe(false);
  });
});

describe('clock helpers', () => {
  it('keep counting from the snapshot without reloading it', () => {
    const s = activeSnapshot(session([ex(0, 'A', [{ done: false }])]), { endAt: NOW + 30_000, totalMs: 90_000 }, NOW);
    expect(elapsedAt(s, NOW)).toBe(7 * MIN);
    expect(elapsedAt(s, NOW + 5000)).toBe(7 * MIN + 5000);
    expect(restLeftAt(s, NOW + 10_000)).toBe(20_000);
    expect(restLeftAt(s, NOW + 31_000)).toBe(0);
  });
  it('a reopened workout does not tick and not resting means no rest left', () => {
    const s = activeSnapshot(session([ex(0, 'A', [{ done: true }])], { endedAt: NOW - 7 * MIN + 42 * MIN }), null, NOW);
    expect(elapsedAt(s, NOW + 99_000)).toBe(42 * MIN);
    expect(restLeftAt(s, NOW)).toBe(0);
  });
});
