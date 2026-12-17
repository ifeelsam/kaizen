import { catalogVersion, exercises, foods } from '@fitness/data';
import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../db/migrate';
import { seedCatalog } from '../db/seed';
import { createStore, type Store } from '../db/store';
import { memoryDb } from '../db/testDb';
import type { Db } from '../db/types';
import { saveOnboarding, type Answers } from '../onboarding/save';
import { WorkoutRunningError, swapExercise, activeSession, addSet, discardWorkout, removeSet, reopenWorkout, finishWorkout, getRest, loadDayPreview, loadLastSets, loadSession, loadSessionRecords, logSet, previousVolume, setRest, startWorkout } from './db';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 14, 9, 0, 0); // Mon 14 Dec 2026, 09:00
const MON = '2026-12-14', WED = '2026-12-16';

const answers: Answers = {
  sex: 'male', ageYears: 30, heightCm: 180, weightKg: 80, goal: 'maintain', goalWeightKg: null, paceKgPerWeek: 0,
  activity: 'moderate', kcalTarget: 2700, proteinG: 130, experience: 'beginner', daysPerWeek: 3, minutesPerSession: 90,
  equipment: 'gym', templateId: 'fullbody-3', weekdays: [0, 2, 4], startWeekday: 0, reminderTime: null,
};

let db: Db;
let store: Store;
let dayA: string;
const all = <T>(sql: string, p: (string | number)[] = []) => db.all<T>(sql, p);

beforeEach(async () => {
  db = memoryDb();
  await migrate(db);
  await seedCatalog(db, { version: catalogVersion, exercises, foods });
  store = createStore(db, { now: () => T0 });
  await saveOnboarding(store, answers, MON, T0);
  dayA = (await all<{ id: string }>("SELECT id FROM program_days WHERE name = 'Full body A'"))[0]!.id;
});

/** A finished earlier session with the given sets of one exercise. */
async function history(exerciseId: string, sets: [number, number][], at = T0 - 7 * DAY, extra: Record<string, number | string> = {}) {
  const s = await store.insert('sessions', { date: '2026-12-07', program_day_id: dayA, name: 'Full body A', started_at: at, ended_at: at + 3_000_000, status: 'done', ...extra });
  for (const [i, [kg, reps]] of sets.entries()) await store.insert('sets', { session_id: s, exercise_id: exerciseId, position: 0, set_index: i, weight_kg: kg, reps, done_at: at + i });
  return s;
}

describe('startWorkout', () => {
  it('creates an active session with every planned set, in order', async () => {
    const id = await startWorkout(db, store, { dayId: dayA, date: MON, short: false, now: T0 });
    const s = await loadSession(db, id);
    expect(s).toMatchObject({ date: MON, name: 'Full body A', programDayId: dayA, startedAt: T0, endedAt: null, status: 'active' });
    expect(s.exercises.map((e) => e.exerciseId)).toEqual(['Barbell_Squat', 'Barbell_Bench_Press_-_Medium_Grip', 'Seated_Cable_Rows', 'Side_Lateral_Raise', 'Cable_Crunch']);
    expect(s.exercises.map((e) => e.sets.length)).toEqual([3, 3, 3, 2, 2]);
    expect(s.exercises[0]).toMatchObject({ name: 'Barbell Squat', repMin: 6, repMax: 10, stepKg: 5 });
    expect(s.exercises.flatMap((e) => e.sets).every((x) => !x.done)).toBe(true);
    expect(s.exercises[0]!.sets.map((x) => x.setIndex)).toEqual([0, 1, 2]);
  });

  it('prefills the first time at zero weight and the bottom of the rep range', async () => {
    const s = await loadSession(db, await startWorkout(db, store, { dayId: dayA, date: MON, short: false, now: T0 }));
    expect(s.exercises[0]!.sets[0]).toMatchObject({ weightKg: 0, reps: 6 });
    expect(s.exercises[0]!.suggestion.kind).toBe('first');
  });

  it('prefills from last time using the progression rule: add the step when every set hit the top', async () => {
    await history('Barbell_Squat', [[60, 10], [60, 10], [60, 10]]);
    const s = await loadSession(db, await startWorkout(db, store, { dayId: dayA, date: MON, short: false, now: T0 }));
    expect(s.exercises[0]!.sets.map((x) => [x.weightKg, x.reps])).toEqual([[65, 6], [65, 6], [65, 6]]);
    expect(s.exercises[0]!.suggestion.kind).toBe('up');
  });

  it('keeps the weight and adds a rep when the top was missed', async () => {
    await history('Barbell_Squat', [[60, 8], [60, 7], [60, 6]]);
    const s = await loadSession(db, await startWorkout(db, store, { dayId: dayA, date: MON, short: false, now: T0 }));
    expect(s.exercises[0]!.sets[0]).toMatchObject({ weightKg: 60, reps: 7 });
  });

  it('the short version fits 30 minutes', async () => {
    const s = await loadSession(db, await startWorkout(db, store, { dayId: dayA, date: MON, short: true, now: T0 }));
    expect(s.exercises.flatMap((e) => e.sets).length).toBeLessThanOrEqual(10);
  });

  it('resumes the running workout instead of starting a second one', async () => {
    const a = await startWorkout(db, store, { dayId: dayA, date: MON, short: false, now: T0 });
    const b = await startWorkout(db, store, { dayId: dayA, date: MON, short: false, now: T0 + 5000 });
    expect(b).toBe(a);
    expect((await all('SELECT 1 FROM sessions')).length).toBe(1);
    expect((await all('SELECT 1 FROM sets')).length).toBe(13);
  });

  it('only one workout runs at a time: starting another one asks, and changes nothing until told', async () => {
    const old = await startWorkout(db, store, { dayId: dayA, date: MON, short: false, now: T0 });
    const attempt = startWorkout(db, store, { dayId: dayA, date: WED, short: false, now: T0 + 2 * DAY });
    await expect(attempt).rejects.toBeInstanceOf(WorkoutRunningError);
    await expect(attempt).rejects.toMatchObject({ running: { id: old, name: expect.any(String) } });
    expect((await loadSession(db, old)).status).toBe('active');
    expect((await all('SELECT 1 FROM sessions')).length).toBe(1);
  });

  it('a different day on the same date is another workout, so it asks too', async () => {
    await startWorkout(db, store, { dayId: dayA, date: MON, short: false, now: T0 });
    const dayB = (await all<{ id: string }>("SELECT id FROM program_days WHERE name = 'Full body B'"))[0]!.id;
    await expect(startWorkout(db, store, { dayId: dayB, date: MON, short: false, now: T0 + 5000 })).rejects.toBeInstanceOf(WorkoutRunningError);
  });

  it('can finish the running workout, keeping it, and start the new one', async () => {
    const old = await startWorkout(db, store, { dayId: dayA, date: MON, short: false, now: T0 });
    const fresh = await startWorkout(db, store, { dayId: dayA, date: WED, short: false, now: T0 + 2 * DAY, replace: 'finish' });
    expect(fresh).not.toBe(old);
    expect((await loadSession(db, old)).status).toBe('done');
    expect((await activeSession(db))!.id).toBe(fresh);
  });

  it('can discard the running workout and start the new one, leaving nothing of the old', async () => {
    const old = await startWorkout(db, store, { dayId: dayA, date: MON, short: false, now: T0 });
    const fresh = await startWorkout(db, store, { dayId: dayA, date: WED, short: false, now: T0 + 2 * DAY, replace: 'discard' });
    expect((await all('SELECT id FROM sessions WHERE deleted = 0')).map((r: any) => r.id)).toEqual([fresh]);
    expect(old).not.toBe(fresh);
  });

  it('refuses a program day that does not exist', async () => {
    await expect(startWorkout(db, store, { dayId: 'nope', date: MON, short: false, now: T0 })).rejects.toThrow(/program day/);
  });
});

describe('logSet', () => {
  it('records weight, reps and the time, and queues it for sync', async () => {
    const id = await startWorkout(db, store, { dayId: dayA, date: MON, short: false, now: T0 });
    const set = (await loadSession(db, id)).exercises[0]!.sets[0]!;
    await logSet(store, set.id, { weightKg: 62.5, reps: 8 }, T0 + 60_000);
    const after = (await loadSession(db, id)).exercises[0]!.sets[0]!;
    expect(after).toMatchObject({ weightKg: 62.5, reps: 8, done: true });
    expect((await all<{ done_at: number }>('SELECT done_at FROM sets WHERE id = ?', [set.id]))[0]!.done_at).toBe(T0 + 60_000);
    expect((await all('SELECT 1 FROM outbox WHERE row_id = ?', [set.id])).length).toBe(1);
  });

  it('can correct a set that was already logged', async () => {
    const id = await startWorkout(db, store, { dayId: dayA, date: MON, short: false, now: T0 });
    const set = (await loadSession(db, id)).exercises[0]!.sets[0]!;
    await logSet(store, set.id, { weightKg: 60, reps: 8 });
    await logSet(store, set.id, { weightKg: 60, reps: 9 });
    expect((await loadSession(db, id)).exercises[0]!.sets[0]).toMatchObject({ reps: 9, done: true });
  });

  it('rejects impossible values and unknown sets', async () => {
    const id = await startWorkout(db, store, { dayId: dayA, date: MON, short: false, now: T0 });
    const set = (await loadSession(db, id)).exercises[0]!.sets[0]!;
    await expect(logSet(store, set.id, { weightKg: -1, reps: 5 })).rejects.toThrow(/weight/);
    await expect(logSet(store, set.id, { weightKg: 50, reps: 1.5 })).rejects.toThrow(/reps/);
    await expect(logSet(store, set.id, { weightKg: Number.NaN, reps: 5 })).rejects.toThrow(/weight/);
    await expect(logSet(store, 'nope', { weightKg: 50, reps: 5 })).rejects.toThrow(/not found/);
  });
});

describe('finishWorkout and discardWorkout', () => {
  it('finishing ends the session and it stops being the active one', async () => {
    const id = await startWorkout(db, store, { dayId: dayA, date: MON, short: false, now: T0 });
    expect((await activeSession(db))!.id).toBe(id);
    await finishWorkout(db, store, id, T0 + 47 * 60_000);
    expect(await activeSession(db)).toBeNull();
    expect(await loadSession(db, id)).toMatchObject({ status: 'done', endedAt: T0 + 47 * 60_000 });
  });

  it('finishing twice keeps the first end time', async () => {
    const id = await startWorkout(db, store, { dayId: dayA, date: MON, short: false, now: T0 });
    await finishWorkout(db, store, id, T0 + 1000);
    await finishWorkout(db, store, id, T0 + 9000);
    expect((await loadSession(db, id)).endedAt).toBe(T0 + 1000);
  });

  it('discarding soft-deletes the session and its sets, so it never counts as history', async () => {
    const id = await startWorkout(db, store, { dayId: dayA, date: MON, short: false, now: T0 });
    const set = (await loadSession(db, id)).exercises[0]!.sets[0]!;
    await logSet(store, set.id, { weightKg: 60, reps: 8 });
    await discardWorkout(db, store, id);
    expect(await activeSession(db)).toBeNull();
    expect((await all<{ deleted: number }>('SELECT deleted FROM sessions'))[0]!.deleted).toBe(1);
    expect((await all('SELECT 1 FROM sets WHERE deleted = 0')).length).toBe(0);
    expect(await loadLastSets(db, ['Barbell_Squat'])).toEqual({});
  });
});

describe('loadLastSets', () => {
  it('uses the most recent finished session that has the exercise', async () => {
    await history('Barbell_Squat', [[50, 10]], T0 - 14 * DAY);
    await history('Barbell_Squat', [[60, 9], [60, 8]], T0 - 7 * DAY);
    expect(await loadLastSets(db, ['Barbell_Squat'])).toEqual({ Barbell_Squat: [{ weightKg: 60, reps: 9 }, { weightKg: 60, reps: 8 }] });
  });

  it('ignores warm-ups, sets never done, deleted sets, running sessions and other exercises', async () => {
    const s = await history('Barbell_Squat', [[60, 9]]);
    await store.insert('sets', { session_id: s, exercise_id: 'Barbell_Squat', position: 0, set_index: 1, weight_kg: 20, reps: 10, is_warmup: 1, done_at: T0 });
    await store.insert('sets', { session_id: s, exercise_id: 'Barbell_Squat', position: 0, set_index: 2, weight_kg: 70, reps: 5, done_at: null });
    const gone = await store.insert('sets', { session_id: s, exercise_id: 'Barbell_Squat', position: 0, set_index: 3, weight_kg: 99, reps: 1, done_at: T0 });
    await store.remove('sets', gone);
    await history('Barbell_Squat', [[100, 1]], T0 - DAY, { status: 'active' });
    expect(await loadLastSets(db, ['Barbell_Squat', 'Seated_Cable_Rows'])).toEqual({ Barbell_Squat: [{ weightKg: 60, reps: 9 }] });
  });

  it('is empty for no exercise ids', async () => {
    expect(await loadLastSets(db, [])).toEqual({});
  });
});

describe('rest timer state', () => {
  it('is saved, read back and cleared', async () => {
    expect(await getRest(db)).toBeNull();
    await setRest(db, { endAt: T0 + 90_000, totalMs: 90_000 });
    expect(await getRest(db)).toEqual({ endAt: T0 + 90_000, totalMs: 90_000 });
    await setRest(db, { endAt: T0 + 105_000, totalMs: 105_000 }); // replaced, not duplicated
    expect(await getRest(db)).toEqual({ endAt: T0 + 105_000, totalMs: 105_000 });
    await setRest(db, null);
    expect(await getRest(db)).toBeNull();
  });

  it('never reaches the sync outbox', async () => {
    await setRest(db, { endAt: 1, totalMs: 1 });
    expect((await all("SELECT 1 FROM outbox WHERE table_name = 'local_state'")).length).toBe(0);
  });
});

describe('loadDayPreview', () => {
  it('lists the day with last time and the suggestion for each exercise', async () => {
    await history('Barbell_Squat', [[60, 10], [60, 10], [60, 10]]);
    const p = await loadDayPreview(db, dayA, false);
    expect(p.name).toBe('Full body A');
    expect(p.exercises.map((e) => e.sets)).toEqual([3, 3, 3, 2, 2]);
    expect(p.exercises[0]).toMatchObject({ name: 'Barbell Squat', last: [{ weightKg: 60, reps: 10 }, { weightKg: 60, reps: 10 }, { weightKg: 60, reps: 10 }], suggestion: { weightKg: 65, reps: 6, kind: 'up' } });
    expect(p.exercises[1]!.last).toBeNull();
    expect(p.exercises[0]!.primary).toEqual(['quadriceps']);
  });
  it('is trimmed for the short version', async () => {
    const p = await loadDayPreview(db, dayA, true);
    expect(p.exercises.reduce((n, e) => n + e.sets, 0)).toBeLessThanOrEqual(10);
  });
});

describe('previousVolume', () => {
  it('is the volume of the last finished session of the same day, before this one', async () => {
    await history('Barbell_Squat', [[60, 10], [60, 10]], T0 - 14 * DAY); // 1200
    await history('Barbell_Squat', [[70, 5]], T0 - 7 * DAY); // 350
    expect(await previousVolume(db, dayA, T0)).toBe(350);
    expect(await previousVolume(db, dayA, T0 - 10 * DAY)).toBe(1200);
    expect(await previousVolume(db, dayA, T0 - 20 * DAY)).toBeNull();
    expect(await previousVolume(db, null, T0)).toBeNull();
  });
});

describe('loadSessionRecords', () => {
  /** A finished session today with one set of Barbell_Squat. */
  async function today(kg: number, reps: number, at = T0) {
    const s = await store.insert('sessions', { date: MON, program_day_id: dayA, name: 'Full body A', started_at: at, ended_at: at + 1000, status: 'done' });
    const set = await store.insert('sets', { session_id: s, exercise_id: 'Barbell_Squat', position: 0, set_index: 0, weight_kg: kg, reps, done_at: at });
    return { s, set };
  }

  it('reports what this session beat from earlier finished sessions', async () => {
    await history('Barbell_Squat', [[60, 8]], T0 - 7 * DAY);
    const { s } = await today(65, 5);
    expect(await loadSessionRecords(db, s)).toEqual([{ exerciseId: 'Barbell_Squat', kind: 'heaviest', weightKg: 65, reps: 5, change: 5 }]);
  });

  it('has nothing to report the first time, or when nothing was beaten', async () => {
    const first = await today(60, 8, T0 - 7 * DAY);
    expect(await loadSessionRecords(db, first.s)).toEqual([]);
    const second = await today(60, 8);
    expect(await loadSessionRecords(db, second.s)).toEqual([]);
  });

  it('only compares with sessions before it: a later session does not change an earlier one\'s records', async () => {
    const early = await today(65, 5, T0 - 7 * DAY);
    await history('Barbell_Squat', [[50, 8]], T0 - 14 * DAY);
    await today(100, 5, T0); // later, heavier
    expect(await loadSessionRecords(db, early.s)).toHaveLength(1);
  });

  it('ignores a session still running, and a discarded one', async () => {
    await history('Barbell_Squat', [[90, 5]], T0 - 3 * DAY, { status: 'active' });
    const gone = await history('Barbell_Squat', [[95, 5]], T0 - 2 * DAY);
    await discardWorkout(db, store, gone);
    await history('Barbell_Squat', [[60, 8]], T0 - 7 * DAY);
    const { s } = await today(65, 5);
    expect(await loadSessionRecords(db, s)).toHaveLength(1);
  });

  it('a deleted set takes its record with it, and a corrected set recomputes', async () => {
    const old = await history('Barbell_Squat', [[80, 5], [60, 8]], T0 - 7 * DAY);
    const { s } = await today(70, 5);
    expect(await loadSessionRecords(db, s)).toEqual([]); // 70 does not beat 80
    const [heavy] = await all<{ id: string }>('SELECT id FROM sets WHERE session_id = ? AND weight_kg = 80', [old]);
    await store.remove('sets', heavy!.id); // the 80 kg set was a typo and is deleted
    expect(await loadSessionRecords(db, s)).toEqual([{ exerciseId: 'Barbell_Squat', kind: 'heaviest', weightKg: 70, reps: 5, change: 10 }]);
    const [light] = await all<{ id: string }>('SELECT id FROM sets WHERE session_id = ? AND weight_kg = 60', [old]);
    await store.update('sets', light!.id, { weight_kg: 72.5 }); // corrected a week later
    expect(await loadSessionRecords(db, s)).toEqual([]);
  });

  it('ignores warm-ups and sets never done', async () => {
    await history('Barbell_Squat', [[60, 8]], T0 - 7 * DAY);
    const { s } = await today(50, 5);
    await store.insert('sets', { session_id: s, exercise_id: 'Barbell_Squat', position: 0, set_index: 1, weight_kg: 120, reps: 3, is_warmup: 1, done_at: T0 });
    await store.insert('sets', { session_id: s, exercise_id: 'Barbell_Squat', position: 0, set_index: 2, weight_kg: 130, reps: 3, done_at: null });
    expect(await loadSessionRecords(db, s)).toEqual([]);
  });

  it('throws for an unknown session', async () => {
    await expect(loadSessionRecords(db, 'nope')).rejects.toThrow(/not found/);
  });
});

describe('editing a finished workout', () => {
  async function finished() {
    const id = await startWorkout(db, store, { dayId: dayA, date: MON, short: false, now: T0 });
    const s = await loadSession(db, id);
    await logSet(store, s.exercises[0]!.sets[0]!.id, { weightKg: 60, reps: 8 }, T0 + 1000);
    await finishWorkout(db, store, id, T0 + 47 * 60_000);
    return id;
  }

  it('reopening makes it the running workout again and keeps its original end time', async () => {
    const id = await finished();
    expect(await activeSession(db)).toBeNull();
    await reopenWorkout(db, store, id);
    expect((await activeSession(db))!.id).toBe(id);
    const s = await loadSession(db, id);
    expect(s).toMatchObject({ status: 'active', endedAt: T0 + 47 * 60_000 });
    expect(s.exercises[0]!.sets[0]).toMatchObject({ weightKg: 60, reps: 8, done: true }); // nothing lost
  });

  it('finishing again keeps the original duration instead of counting the time it was closed', async () => {
    const id = await finished();
    await reopenWorkout(db, store, id);
    const s = await loadSession(db, id);
    await logSet(store, s.exercises[0]!.sets[1]!.id, { weightKg: 60, reps: 7 }, T0 + 3 * DAY); // a late correction, days later
    await finishWorkout(db, store, id, T0 + 3 * DAY + 5000);
    expect(await loadSession(db, id)).toMatchObject({ status: 'done', endedAt: T0 + 47 * 60_000 });
  });

  it('reopening a workout that is already running changes nothing', async () => {
    const id = await startWorkout(db, store, { dayId: dayA, date: MON, short: false, now: T0 });
    await reopenWorkout(db, store, id);
    expect((await loadSession(db, id)).status).toBe('active');
  });

  it('will not reopen one while a different workout is running', async () => {
    const old = await finished();
    await startWorkout(db, store, { dayId: dayA, date: WED, short: false, now: T0 + 2 * DAY });
    await expect(reopenWorkout(db, store, old)).rejects.toThrow(/running/);
    expect((await loadSession(db, old)).status).toBe('done');
  });

  it('an unknown or discarded session cannot be reopened', async () => {
    await expect(reopenWorkout(db, store, 'nope')).rejects.toThrow(/not found/);
    const id = await finished();
    await discardWorkout(db, store, id);
    await expect(reopenWorkout(db, store, id)).rejects.toThrow(/not found/);
  });

  it('a skipped set can be logged late, and counts', async () => {
    const id = await finished();
    await reopenWorkout(db, store, id);
    const s = await loadSession(db, id);
    const skipped = s.exercises[1]!.sets[0]!;
    await logSet(store, skipped.id, { weightKg: 50, reps: 10 }, T0 + 60_000);
    expect((await loadSession(db, id)).exercises[1]!.sets[0]).toMatchObject({ weightKg: 50, reps: 10, done: true });
  });

  it('adds an extra set that copies the last one', async () => {
    const id = await finished();
    const before = (await loadSession(db, id)).exercises[0]!;
    await logSet(store, before.sets[2]!.id, { weightKg: 62.5, reps: 6 }, T0 + 2000);
    const newId = await addSet(db, store, id, 0);
    const after = (await loadSession(db, id)).exercises[0]!;
    expect(after.sets).toHaveLength(before.sets.length + 1);
    expect(after.sets[after.sets.length - 1]).toMatchObject({ id: newId, setIndex: before.sets.length, weightKg: 62.5, reps: 6, done: false });
    expect((await all('SELECT 1 FROM outbox WHERE row_id = ?', [newId])).length).toBe(1);
  });

  it('cannot add a set to an exercise that is not in the workout', async () => {
    const id = await finished();
    await expect(addSet(db, store, id, 42)).rejects.toThrow(/exercise/);
  });

  it('removes a set as a tombstone, and a removed done set no longer counts toward records or history', async () => {
    const id = await finished();
    const set = (await loadSession(db, id)).exercises[0]!.sets[0]!;
    await removeSet(store, set.id);
    const s = await loadSession(db, id);
    expect(s.exercises[0]!.sets.map((x) => x.id)).not.toContain(set.id);
    expect((await all<{ deleted: number }>('SELECT deleted FROM sets WHERE id = ?', [set.id]))[0]!.deleted).toBe(1);
    expect(await loadLastSets(db, ['Barbell_Squat'])).toEqual({});
  });
});

describe('swapExercise', () => {
  const OTHER = 'Dumbbell_Bench_Press';

  async function started() {
    const id = await startWorkout(db, store, { dayId: dayA, date: MON, short: false, now: T0 });
    const s = await loadSession(db, id);
    return { id, first: s.exercises[0]!, second: s.exercises[1]! };
  }

  it('uses the other exercise for every set of that slot, in this workout only', async () => {
    const { id, first } = await started();
    await swapExercise(db, store, id, first.position, OTHER);
    const after = await loadSession(db, id);
    const slot = after.exercises.find((e) => e.position === first.position)!;
    expect(slot.exerciseId).toBe(OTHER);
    expect(slot.sets).toHaveLength(first.sets.length);
    // the program itself is unchanged
    expect((await all('SELECT exercise_id FROM program_day_exercises WHERE program_day_id = ? AND exercise_id = ?', [dayA, OTHER])).length).toBe(0);
  });

  it('takes the weight from your last time with the new exercise, or starts from nothing', async () => {
    const { id, first } = await started();
    await history(OTHER, [[22.5, 10], [22.5, 10], [22.5, 10]]);
    await swapExercise(db, store, id, first.position, OTHER);
    const slot = (await loadSession(db, id)).exercises.find((e) => e.position === first.position)!;
    expect(slot.sets.every((s) => s.weightKg === 22.5 + first.stepKg || s.weightKg === 22.5)).toBe(true);
    expect(slot.sets[0]!.weightKg).toBeGreaterThan(0);
  });

  it('starts the sets at the new exercise\'s own rep range, so the screen and the sets agree', async () => {
    const { id, first } = await started();
    await swapExercise(db, store, id, first.position, OTHER);
    const slot = (await loadSession(db, id)).exercises.find((e) => e.position === first.position)!;
    expect(slot.sets.every((s) => s.reps === slot.repMin)).toBe(true);
  });

  it('is queued for sync like any change: every set of the slot is stamped and in the outbox', async () => {
    const { id, first } = await started();
    const later = createStore(db, { now: () => T0 + 60_000 });
    await swapExercise(db, later, id, first.position, OTHER);
    for (const s of first.sets) {
      const [row] = await all<{ updated_at: number; exercise_id: string }>('SELECT updated_at, exercise_id FROM sets WHERE id = ?', [s.id]);
      expect(row).toMatchObject({ updated_at: T0 + 60_000, exercise_id: OTHER });
      const [q] = await all<{ queued_at: number }>("SELECT queued_at FROM outbox WHERE table_name = 'sets' AND row_id = ?", [s.id]);
      expect(q!.queued_at).toBe(T0 + 60_000);
    }
  });

  it('refuses once a set of that exercise is logged', async () => {
    const { id, first } = await started();
    await logSet(store, first.sets[0]!.id, { weightKg: 50, reps: 8 }, T0 + 1000);
    await expect(swapExercise(db, store, id, first.position, OTHER)).rejects.toThrow(/already logged/);
    expect((await loadSession(db, id)).exercises[0]!.exerciseId).toBe(first.exerciseId);
  });

  it('refuses an exercise that is already in the workout, one that does not exist, and a slot that does not exist', async () => {
    const { id, first, second } = await started();
    await expect(swapExercise(db, store, id, first.position, second.exerciseId)).rejects.toThrow(/already in this workout/);
    await expect(swapExercise(db, store, id, first.position, 'nope')).rejects.toThrow(/not found/);
    await expect(swapExercise(db, store, id, 99, OTHER)).rejects.toThrow(/no exercise at position/);
  });

  it('swapping to the same exercise changes nothing, and a finished workout cannot be changed', async () => {
    const { id, first } = await started();
    await swapExercise(db, store, id, first.position, first.exerciseId);
    expect((await loadSession(db, id)).exercises[0]!.exerciseId).toBe(first.exerciseId);
    await finishWorkout(db, store, id, T0 + 5000);
    await expect(swapExercise(db, store, id, first.position, OTHER)).rejects.toThrow(/finished/);
  });
});
