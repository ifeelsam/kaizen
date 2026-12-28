import { catalogVersion, exercises, foods } from '@fitness/data';
import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../db/migrate';
import { seedCatalog } from '../db/seed';
import { createStore, type Store } from '../db/store';
import { memoryDb } from '../db/testDb';
import type { Db } from '../db/types';
import { logMeal } from '../food/db';
import { saveOnboarding, type Answers } from '../onboarding/save';
import { loadDay, loadHistoryMonth, loadProgress, loadWeekRings } from './queries';

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime(); // local time, December 2026
const item = (name: string, kcal: number, protein = 5) => ({ foodId: null, name, amount: 1, unit: 'portion', grams: 100, kcal, protein, carbs: 10, fat: 2 });

const answers: Answers = {
  weightKg: 80, goal: 'lose', goalWeightKg: 74, paceKgPerWeek: 0.5,
  kcalTarget: 2200, proteinG: 160, stepsTarget: 5000, units: 'metric', experience: 'beginner', daysPerWeek: 3, minutesPerSession: 90, equipment: 'gym', templateId: 'fullbody-3', weekdays: [0, 2, 4], startWeekday: 0, reminderTime: null,
};

let db: Db;
let store: Store;
const all = <T>(sql: string, p: (string | number)[] = []) => db.all<T>(sql, p);

beforeEach(async () => {
  db = memoryDb();
  await migrate(db);
  await seedCatalog(db, { version: catalogVersion, exercises, foods });
  store = createStore(db, { now: () => at(14, 9) });
});

describe('loadDay', () => {
  it('collects the meals, weigh-ins, finished workouts, totals and steps of one day', async () => {
    await logMeal(store, { date: '2026-12-14', eatenAt: at(14, 13, 30), slot: 'lunch', items: [item('Rajma chawal', 520.4, 20)] });
    await logMeal(store, { date: '2026-12-14', eatenAt: at(14, 8, 40), slot: 'breakfast', items: [item('Chai', 40, 1), item('Aloo parathas', 500, 10)] });
    await logMeal(store, { date: '2026-12-13', eatenAt: at(13, 20), slot: 'dinner', items: [item('Yesterday', 900)] });
    await store.insert('weigh_ins', { measured_at: at(14, 8, 10), weight_kg: 82.4 });
    await store.insert('weigh_ins', { measured_at: at(13, 23, 59), weight_kg: 99 }); // yesterday
    await store.insert('daily_steps', { date: '2026-12-14', steps: 3214 });
    await store.insert('sessions', { date: '2026-12-14', name: 'Pull', started_at: at(14, 18), ended_at: at(14, 18) + 47 * 60_000, status: 'done' });
    await store.insert('sessions', { date: '2026-12-14', name: 'Running', started_at: at(14, 19), status: 'active' });

    const d = await loadDay(db, '2026-12-14');
    expect(d.meals.map((m) => [m.names, Math.round(m.kcal), m.slot])).toEqual([[['Chai', 'Aloo parathas'], 540, 'breakfast'], [['Rajma chawal'], 520, 'lunch']]);
    expect(d.weighIns.map((w) => w.kg)).toEqual([82.4]);
    expect(d.sessions.map((s) => [s.name, s.minutes])).toEqual([['Pull', 47]]);
    expect(d.totals.kcal).toBe(1060.4);
    expect(d.steps).toBe(3214);
  });

  it('includes workouts read from Health Connect, labelled, and not deleted ones', async () => {
    await store.insert('activities', { started_at: at(14, 7), ended_at: at(14, 7, 35), kind: '79', title: null });
    await store.insert('activities', { started_at: at(14, 18), ended_at: at(14, 18, 40), kind: '56', title: 'Park run' });
    const gone = await store.insert('activities', { started_at: at(14, 12), ended_at: at(14, 12, 10), kind: '8', title: null });
    await store.remove('activities', gone);
    await store.insert('activities', { started_at: at(13, 12), ended_at: at(13, 13), kind: '8', title: null }); // yesterday
    expect((await loadDay(db, '2026-12-14')).activities.map((a) => [a.title, a.minutes])).toEqual([['Walk', 35], ['Park run', 40]]);
  });

  it('shows each finished workout with its sets done and the records it set', async () => {
    const ex = exercises[0]!.id;
    const old = await store.insert('sessions', { date: '2026-12-10', name: 'Before', started_at: at(10, 18), ended_at: at(10, 19), status: 'done' });
    await store.insert('sets', { session_id: old, exercise_id: ex, position: 0, set_index: 0, weight_kg: 60, reps: 8, done_at: at(10, 18, 10) });
    const s = await store.insert('sessions', { date: '2026-12-14', name: 'Legs', started_at: at(14, 14, 43), ended_at: at(14, 15, 35), status: 'done' });
    await store.insert('sets', { session_id: s, exercise_id: ex, position: 0, set_index: 0, weight_kg: 80, reps: 8, done_at: at(14, 14, 50) });
    await store.insert('sets', { session_id: s, exercise_id: ex, position: 0, set_index: 1, weight_kg: 60, reps: 8, done_at: at(14, 15) });
    await store.insert('sets', { session_id: s, exercise_id: ex, position: 0, set_index: 2, weight_kg: 60, reps: 8 }); // planned, not done
    const gone = await store.insert('sets', { session_id: s, exercise_id: ex, position: 0, set_index: 3, weight_kg: 60, reps: 8, done_at: at(14, 15, 1) });
    await store.remove('sets', gone);
    const [day] = (await loadDay(db, '2026-12-14')).sessions;
    expect(day).toMatchObject({ name: 'Legs', minutes: 52, endedAt: at(14, 15, 35), sets: 2 });
    expect(day!.records).toBeGreaterThan(0);
  });

  it('shows one walk when it came twice from Health Connect, and keeps different workouts apart', async () => {
    await store.insert('activities', { started_at: at(14, 8, 55), ended_at: at(14, 9, 3), kind: '79', title: null });
    await store.insert('activities', { started_at: at(14, 8, 55), ended_at: at(14, 9, 3), kind: '79', title: null });
    await store.insert('activities', { started_at: at(14, 10, 10), ended_at: at(14, 10, 19), kind: '79', title: null });
    await store.insert('activities', { started_at: at(14, 10, 10), ended_at: at(14, 10, 19), kind: '79', title: null });
    await store.insert('activities', { started_at: at(14, 10, 10), ended_at: at(14, 10, 19), kind: '56', title: null }); // another kind at the same time
    expect((await loadDay(db, '2026-12-14')).activities.map((a) => [a.title, a.minutes])).toEqual([['Walk', 8], ['Walk', 9], ['Run', 9]]);
  });

  it('is empty, with null steps, for a day with nothing', async () => {
    expect(await loadDay(db, '2026-12-14')).toEqual({ meals: [], weighIns: [], sessions: [], activities: [], totals: { kcal: 0, protein: 0, carbs: 0, fat: 0 }, steps: null });
  });

  it('ignores deleted meals, items and weigh-ins', async () => {
    const m = await logMeal(store, { date: '2026-12-14', eatenAt: at(14, 8), slot: 'breakfast', items: [item('Chai', 40)] });
    await store.remove('meals', m);
    const w = await store.insert('weigh_ins', { measured_at: at(14, 7), weight_kg: 80 });
    await store.remove('weigh_ins', w);
    const d = await loadDay(db, '2026-12-14');
    expect([d.meals, d.weighIns]).toEqual([[], []]);
  });
});

describe('loadWeekRings', () => {
  it('gives calories, protein and steps for each of the seven days', async () => {
    await logMeal(store, { date: '2026-12-14', eatenAt: at(14, 8), slot: 'breakfast', items: [item('A', 1000, 50)] });
    await logMeal(store, { date: '2026-12-14', eatenAt: at(14, 13), slot: 'lunch', items: [item('B', 500, 30)] });
    await logMeal(store, { date: '2026-12-16', eatenAt: at(16, 13), slot: 'lunch', items: [item('C', 700, 40)] });
    await logMeal(store, { date: '2026-12-21', eatenAt: at(21, 13), slot: 'lunch', items: [item('Next week', 999)] });
    await store.insert('daily_steps', { date: '2026-12-15', steps: 8000 });
    const w = await loadWeekRings(db, '2026-12-14');
    expect(w.map((d) => d.date)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
    expect(w.map((d) => d.kcal)).toEqual([1500, 0, 700, 0, 0, 0, 0]);
    expect(w[0]!.protein).toBe(80);
    expect(w[1]!.steps).toBe(8000);
    expect(w[0]!.steps).toBe(0);
  });
});

describe('loadProgress', () => {
  it('is empty before onboarding', async () => {
    expect(await loadProgress(db, '2026-12-14')).toMatchObject({ profile: null, program: null, weighings: [], doneDates: [], mealDates: [] });
  });

  it('gathers weigh-ins by local day, goal and targets, the program, overrides, finished sessions and recent meal days', async () => {
    await saveOnboarding(store, answers, '2026-12-07', at(7, 9));
    await store.insert('weigh_ins', { measured_at: at(10, 7), weight_kg: 81.2 });
    const gone = await store.insert('weigh_ins', { measured_at: at(11, 7), weight_kg: 50 });
    await store.remove('weigh_ins', gone);
    await store.insert('sessions', { date: '2026-12-09', name: 'A', started_at: at(9, 18), ended_at: at(9, 19), status: 'done' });
    await store.insert('sessions', { date: '2026-12-11', name: 'B', started_at: at(11, 18), status: 'active' });
    await logMeal(store, { date: '2026-12-13', eatenAt: at(13, 8), slot: 'breakfast', items: [item('A', 100)] });
    await logMeal(store, { date: '2026-12-01', eatenAt: at(1, 8), slot: 'breakfast', items: [item('Old', 100)] });
    const p = await loadProgress(db, '2026-12-14');
    expect(p.weighings.map((w) => [w.date, w.weightKg])).toEqual([['2026-12-07', 80], ['2026-12-10', 81.2]]);
    expect(p.profile).toMatchObject({ goal: 'lose', paceKgPerWeek: 0.5, goalKg: 74, kcal: 2200, protein: 160, stepsTarget: 5000 });
    expect(p.program).toMatchObject({ startedOn: '2026-12-07' });
    expect(p.program!.days.map((d) => d.weekday)).toEqual([0, 2, 4]);
    expect(p.doneDates).toEqual(['2026-12-09']);
    expect(p.mealDates).toEqual(['2026-12-13']); // only the last 7 days
  });

  it('gives the profile its id and sex, for the adaptive target card', async () => {
    await saveOnboarding(store, answers, '2026-12-07', at(7, 9));
    await db.run("UPDATE profile SET sex = 'male'"); // asked by versions before 0.17
    const p = await loadProgress(db, '2026-12-14');
    expect(p.profile).toMatchObject({ sex: 'male' });
    expect(p.profile!.id).toEqual(expect.any(String));
  });

  it('adds up calories per day for the last 35 days, leaving out deleted meals and items', async () => {
    await saveOnboarding(store, answers, '2026-12-07', at(7, 9));
    await logMeal(store, { date: '2026-12-13', eatenAt: at(13, 8), slot: 'breakfast', items: [item('A', 400), item('B', 300)] });
    await logMeal(store, { date: '2026-12-13', eatenAt: at(13, 19), slot: 'dinner', items: [item('C', 900)] });
    await logMeal(store, { date: '2026-12-12', eatenAt: at(12, 8), slot: 'breakfast', items: [item('D', 500)] });
    const gone = await logMeal(store, { date: '2026-12-11', eatenAt: at(11, 8), slot: 'breakfast', items: [item('E', 700)] });
    await store.remove('meals', gone);
    await logMeal(store, { date: '2026-10-01', eatenAt: new Date(2026, 9, 1, 8).getTime(), slot: 'breakfast', items: [item('Old', 999)] }); // older than 35 days
    const p = await loadProgress(db, '2026-12-14');
    expect(p.foodDays).toEqual([{ date: '2026-12-12', kcal: 500 }, { date: '2026-12-13', kcal: 1600 }]);
  });
});

describe('loadHistoryMonth', () => {
  it('lists the finished sessions of the month with minutes and volume, and what the plan holds for the rest', async () => {
    await saveOnboarding(store, answers, '2026-12-07', at(7, 9));
    const s = await store.insert('sessions', { date: '2026-12-09', name: 'Full body B', started_at: at(9, 18), ended_at: at(9, 18) + 50 * 60_000, status: 'done' });
    await store.insert('sets', { session_id: s, exercise_id: 'x', position: 0, set_index: 0, weight_kg: 100, reps: 5, done_at: at(9, 18) });
    await store.insert('sessions', { date: '2026-11-30', name: 'Last month', started_at: at(1, 1), ended_at: at(1, 2), status: 'done' }); // other month
    const h = await loadHistoryMonth(db, '2026-12-01');
    expect(h.sessions).toEqual([{ id: s, date: '2026-12-09', name: 'Full body B', minutes: 50, volumeKg: 500 }]);
    expect(h.days.map((d) => d.name)).toEqual(['Full body A', 'Full body B', 'Full body C']);
    expect(h.days[0]).toHaveProperty('weekday', 0);
    expect(Array.isArray(h.overrides)).toBe(true);
  });

  it('has no plan before a program exists', async () => {
    expect(await loadHistoryMonth(db, '2026-12-01')).toEqual({ sessions: [], days: [], overrides: [] });
  });
});
