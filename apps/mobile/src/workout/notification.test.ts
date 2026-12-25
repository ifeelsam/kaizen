import { describe, expect, it } from 'vitest';
import { notificationFor } from './notification';
import type { ActiveSnapshot } from './snapshot';

const NOW = 1_800_000_000_000;
const kg = (v: number) => `${v} kg`;

function snap(over: Partial<ActiveSnapshot> = {}): ActiveSnapshot {
  return {
    id: 's', name: 'Legs', programDayId: 'd', startedAt: NOW - 7 * 60_000, endedAt: null, elapsedMs: 7 * 60_000,
    exerciseNumber: 2, exerciseCount: 6, segments: [], currentExerciseId: 'rdl', currentExerciseName: 'Romanian Deadlift',
    setNumber: 2, setCount: 3, setsDone: 4, setsTotal: 17, rest: null, draftAt: 0, next: { setNumber: 2, weightKg: 60, reps: 8 }, ...over,
  };
}

describe('notificationFor', () => {
  it('while lifting: the exercise and set, and a clock counting up from the start', () => {
    expect(notificationFor(snap(), kg)).toEqual({
      title: 'Romanian Deadlift',
      text: 'Legs · set 2 of 3',
      chronometer: { atMs: NOW - 7 * 60_000, countDown: false },
      sessionId: 's',
    });
  });

  it('while resting: the time left counting down to the end of the rest, and what comes next', () => {
    expect(notificationFor(snap({ rest: { endAt: NOW + 48_000, leftMs: 48_000, totalMs: 90_000 } }), kg)).toEqual({
      title: 'Resting',
      text: 'Next: set 2, 60 kg × 8',
      chronometer: { atMs: NOW + 48_000, countDown: true },
      sessionId: 's',
    });
  });

  it('resting with nothing left to do says so', () => {
    expect(notificationFor(snap({ next: null, rest: { endAt: NOW + 1000, leftMs: 1000, totalMs: 90_000 } }), kg).text).toBe('Nothing left: finish up');
  });

  it('a reopened (edited) workout has a fixed length, so no ticking clock', () => {
    expect(notificationFor(snap({ endedAt: NOW - 60_000 }), kg).chronometer).toBeNull();
  });

  it('falls back to the workout name with no exercises', () => {
    const n = notificationFor(snap({ currentExerciseName: null, setCount: 0, setNumber: 0, exerciseCount: 0 }), kg);
    expect(n.title).toBe('Legs');
    expect(n.text).toBe('Workout in progress');
  });
});
