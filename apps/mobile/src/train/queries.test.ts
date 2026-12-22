import { catalogVersion, exercises, foods } from '@fitness/data';
import { resolveWeek, restTodayShift, swapSlots } from '@fitness/stats';
import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../db/migrate';
import { seedCatalog } from '../db/seed';
import { createStore, type Store } from '../db/store';
import { memoryDb } from '../db/testDb';
import type { Db } from '../db/types';
import { saveOnboarding, type Answers } from '../onboarding/save';
import { commitSlots, loadWeek } from './queries';

const NOW = Date.UTC(2026, 11, 14, 9, 0, 0);
const WEEK = '2026-12-14'; // Monday
const [MON, WED, FRI] = ['2026-12-14', '2026-12-16', '2026-12-18'];

const answers: Answers = {
  sex: 'male', ageYears: 30, heightCm: 180, weightKg: 80, goal: 'maintain', goalWeightKg: null, paceKgPerWeek: 0,
  activity: 'moderate', kcalTarget: 2700, proteinG: 130, experience: 'beginner', daysPerWeek: 3, minutesPerSession: 60,
  equipment: 'gym', templateId: 'fullbody-3', weekdays: [0, 2, 4], startWeekday: 0, reminderTime: null,
};

let db: Db;
let store: Store;
const all = <T>(sql: string, p: (string | number)[] = []) => db.all<T>(sql, p);

beforeEach(async () => {
  db = memoryDb();
  await migrate(db);
  await seedCatalog(db, { version: catalogVersion, exercises, foods });
  store = createStore(db, { now: () => NOW });
});

describe('loadWeek', () => {
  it('is null before there is a program', async () => {
    expect(await loadWeek(db, WEEK)).toBeNull();
  });

  it('returns the program days with their exercises, muscles and rep ranges, in order', async () => {
    await saveOnboarding(store, answers, MON, NOW);
    const w = (await loadWeek(db, WEEK))!;
    expect(w.days.map((d) => [d.name, d.weekday])).toEqual([['Full body A', 0], ['Full body B', 2], ['Full body C', 4]]);
    const squat = w.days[0]!.exercises[0]!;
    expect(squat).toMatchObject({ exerciseId: 'Barbell_Squat', name: 'Barbell Squat', sets: 3, repMin: 6, repMax: 10 });
    expect(squat.primary).toEqual(['quadriceps']);
    expect(Array.isArray(squat.secondary)).toBe(true);
    expect(w.overrides).toEqual([]);
    expect(w.done).toEqual({});
  });

  it('keeps the original program when onboarding was done again and left a second active one, so swaps and history still match', async () => {
    await saveOnboarding(store, answers, MON, NOW);
    const first = await all<{ id: string }>("SELECT id FROM program_days ORDER BY position");
    await store.insert('schedule_overrides', { date: '2026-12-15', program_day_id: first[0]!.id, is_rest: 0, short: 0 });
    const later = createStore(db, { now: () => NOW + 3_600_000 });
    await saveOnboarding(later, answers, MON, NOW + 3_600_000);
    expect((await all("SELECT id FROM programs WHERE active = 1")).length).toBe(2);
    const w = (await loadWeek(db, WEEK))!;
    expect(w.days.map((d) => d.id)).toEqual(first.map((d) => d.id));
    const week = resolveWeek(WEEK, w.days, w.overrides);
    expect(week[1]!.dayId).toBe(first[0]!.id); // the day swapped onto Tuesday is still on Tuesday
  });

  it('ignores an inactive program, a deleted program day and a deleted exercise row', async () => {
    await saveOnboarding(store, answers, MON, NOW);
    const other = await store.insert('programs', { name: 'Old', started_on: '2026-01-01', active: 0 });
    await store.insert('program_days', { program_id: other, position: 0, name: 'Old day', weekday: 1 });
    const [gone] = await all<{ id: string }>("SELECT id FROM program_days WHERE name = 'Full body C'");
    await store.remove('program_days', gone!.id);
    const [row] = await all<{ id: string }>("SELECT e.id FROM program_day_exercises e JOIN program_days d ON d.id = e.program_day_id WHERE d.name = 'Full body A' AND e.position = 0");
    await store.remove('program_day_exercises', row!.id);
    const w = (await loadWeek(db, WEEK))!;
    expect(w.days.map((d) => d.name)).toEqual(['Full body A', 'Full body B']);
    expect(w.days[0]!.exercises[0]!.exerciseId).not.toBe('Barbell_Squat');
  });

  it('reports finished sessions this week with minutes and working volume', async () => {
    await saveOnboarding(store, answers, MON, NOW);
    const start = Date.UTC(2026, 11, 14, 7, 0, 0);
    const s = await store.insert('sessions', { date: MON, name: 'Full body A', started_at: start, ended_at: start + 61 * 60_000, status: 'done' });
    const set = (kg: number, reps: number, extra: Record<string, number | null> = {}) =>
      store.insert('sets', { session_id: s, exercise_id: 'Barbell_Squat', position: 0, set_index: 0, weight_kg: kg, reps, done_at: start, ...extra });
    await set(100, 5); // 500
    await set(100, 5); // 500
    await set(40, 10, { is_warmup: 1 }); // warm-up: not counted
    await set(120, 3, { done_at: null }); // planned, never done: not counted
    const gone = await set(200, 1);
    await store.remove('sets', gone); // deleted: not counted
    await store.insert('sessions', { date: WED, name: 'Full body B', started_at: start, status: 'active' }); // still running: not done
    await store.insert('sessions', { date: '2026-12-21', name: 'next week', started_at: start, ended_at: start + 1000, status: 'done' }); // other week
    expect((await loadWeek(db, WEEK))!.done).toEqual({ [MON]: { sessionId: s, minutes: 61, volumeKg: 1000 } });
  });
});

describe('commitSlots', () => {
  beforeEach(async () => {
    await saveOnboarding(store, answers, MON, NOW);
  });
  const resolved = async () => {
    const w = (await loadWeek(db, WEEK))!;
    return { w, week: resolveWeek(WEEK, w.days, w.overrides) };
  };
  const dayName = (w: Awaited<ReturnType<typeof resolved>>['w'], id: string | null) => (id ? w.days.find((d) => d.id === id)!.name.replace('Full body ', '') : '-');

  it('stores a swap as overrides and queues them for sync', async () => {
    const before = await all<{ n: number }>('SELECT count(*) n FROM outbox');
    const { week } = await resolved();
    await commitSlots(db, store, swapSlots(week, 2, 4, WED));
    const { w, week: after } = await resolved();
    expect(after.map((s) => dayName(w, s.dayId)).join('')).toBe('A-C-B--');
    expect(w.overrides.length).toBe(2);
    const now = await all<{ n: number }>('SELECT count(*) n FROM outbox');
    expect(now[0]!.n - before[0]!.n).toBe(2);
  });

  it('undo (writing back the previous days) leaves no live overrides', async () => {
    const { week } = await resolved();
    const changed = swapSlots(week, 2, 4, WED);
    await commitSlots(db, store, changed);
    await commitSlots(db, store, changed.map((c) => week.find((s) => s.date === c.date)!));
    const { w } = await resolved();
    expect(w.overrides).toEqual([]);
    expect((await all('SELECT 1 FROM schedule_overrides WHERE deleted = 1')).length).toBe(2); // tombstones, never hard deleted
  });

  it('a second swap updates the stored rows rather than adding more', async () => {
    let { week } = await resolved();
    await commitSlots(db, store, swapSlots(week, 2, 4, WED));
    ({ week } = await resolved());
    await commitSlots(db, store, swapSlots(week, 2, 3, WED)); // Wed (now C) onto Thu
    const { w, week: after } = await resolved();
    expect(after.map((s) => dayName(w, s.dayId)).join('')).toBe('A--CB--');
    expect((await all('SELECT 1 FROM schedule_overrides WHERE deleted = 0')).length).toBe(w.overrides.length);
  });

  it('rest today and shift moves the session a day later, and the rest day is used up', async () => {
    const { week } = await resolved();
    await commitSlots(db, store, restTodayShift(week, WED)!);
    const { w, week: after } = await resolved();
    expect(after.map((s) => dayName(w, s.dayId)).join('')).toBe('A--BC--');
  });

  it('stores a short version and brings it back', async () => {
    const { week } = await resolved();
    await commitSlots(db, store, [{ date: WED, dayId: week[2]!.dayId, short: true }]);
    expect((await resolved()).week[2]!.short).toBe(true);
    await commitSlots(db, store, [{ date: WED, dayId: week[2]!.dayId, short: false }]);
    expect((await resolved()).w.overrides).toEqual([]);
  });

  it('writes nothing if one of the writes fails', async () => {
    const { week } = await resolved();
    const flaky: Db = { ...db, run: (sql, p) => (sql.includes('INSERT INTO schedule_overrides') && p?.[0] && String(p).includes(FRI) ? Promise.reject(new Error('disk full')) : db.run(sql, p)) };
    await expect(commitSlots(flaky, createStore(flaky, { now: () => NOW }), swapSlots(week, 2, 4, WED))).rejects.toThrow('disk full');
    expect((await resolved()).w.overrides).toEqual([]);
  });
});
