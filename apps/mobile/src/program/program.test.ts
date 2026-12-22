import { catalogVersion, exercises, foods, templates } from '@fitness/data';
import { draftProblem, resolveWeek, searchLibrary, workoutStreak, type ProgramDraft } from '@fitness/stats';
import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../db/migrate';
import { seedCatalog } from '../db/seed';
import { createStore, type Store } from '../db/store';
import { memoryDb } from '../db/testDb';
import type { Db } from '../db/types';
import { saveOnboarding, type Answers } from '../onboarding/save';
import { loadProgress } from '../today/queries';
import { commitSlots, loadWeek } from '../train/queries';
import { draftFromTemplate, listPrograms, loadDraft, removeProgram, saveProgram, switchProgram } from './db';
import { loadLibrary, WELL_KNOWN } from './library';

const MON = '2026-12-14';
const WED = '2026-12-16';
let clock = Date.UTC(2026, 11, 14, 9);
const answers: Answers = {
  sex: 'male', ageYears: 30, heightCm: 180, weightKg: 80, goal: 'maintain', goalWeightKg: null, paceKgPerWeek: 0,
  activity: 'moderate', kcalTarget: 2700, proteinG: 130, experience: 'beginner', daysPerWeek: 3, minutesPerSession: 60,
  equipment: 'gym', templateId: 'fullbody-3', weekdays: [0, 2, 4], startWeekday: 0, reminderTime: null,
};
const ex = (exerciseId: string) => ({ exerciseId, name: exerciseId, primary: [], secondary: [], sets: 3, repMin: 8, repMax: 12, stepKg: 2.5 });
const mine = (): ProgramDraft => ({ templateId: null, name: ' My plan ', days: [{ name: 'Arms', weekday: 5, exercises: [ex('Barbell_Curl')] }, { name: 'Legs', weekday: 1, exercises: [ex('Barbell_Squat'), ex('Leg_Press')] }] });

let db: Db;
let store: Store;
let original: string;
beforeEach(async () => {
  db = memoryDb();
  await migrate(db);
  await seedCatalog(db, { version: catalogVersion, exercises, foods });
  store = createStore(db, { now: () => (clock += 1000) });
  await saveOnboarding(store, answers, '2026-11-30', clock);
  original = (await listPrograms(db))[0]!.id;
  await db.run('DELETE FROM outbox');
});
const queued = async () => (await db.all<{ table_name: string }>('SELECT table_name FROM outbox ORDER BY table_name')).map((r) => r.table_name);

describe('saveProgram', () => {
  it('saves a new program without using it, days in weekday order, all queued for the server', async () => {
    const id = await saveProgram(db, store, mine(), MON);
    const d = await loadDraft(db, id);
    expect(d.name).toBe('My plan');
    expect(d.days.map((x) => [x.name, x.weekday, x.exercises.map((e) => e.name)])).toEqual([['Legs', 1, ['Barbell Squat', 'Leg Press']], ['Arms', 5, ['Barbell Curl']]]);
    expect((await listPrograms(db)).map((p) => [p.id, p.current])).toEqual([[original, true], [id, false]]);
    expect(await queued()).toEqual(['program_day_exercises', 'program_day_exercises', 'program_day_exercises', 'program_days', 'program_days', 'programs']);
  });

  it('writes nothing when nothing changed, and only the changed row when one did', async () => {
    const d = await loadDraft(db, original);
    await saveProgram(db, store, d, MON);
    expect(await queued()).toEqual([]);
    d.days[0]!.exercises[0]!.sets = 5;
    await saveProgram(db, store, d, MON);
    expect(await queued()).toEqual(['program_day_exercises']);
  });

  it('keeps ids when exercises are reordered, and tombstones a removed day with its exercises', async () => {
    const d = await loadDraft(db, original);
    const [first, second] = d.days[0]!.exercises;
    d.days[0]!.exercises.splice(0, 2, second!, first!);
    d.days.pop();
    await saveProgram(db, store, d, MON);
    const after = await loadDraft(db, original);
    expect(after.days).toHaveLength(2);
    expect(after.days[0]!.exercises.slice(0, 2).map((e) => e.id)).toEqual([second!.id, first!.id]);
    const [left] = await db.all<{ n: number }>("SELECT COUNT(*) n FROM program_day_exercises e JOIN program_days d ON d.id = e.program_day_id WHERE d.deleted = 1 AND e.deleted = 0");
    expect(left!.n).toBe(0);
  });

  it('drops moved days from today on when the current plan gets other weekdays, but not when only sets change', async () => {
    const w = (await loadWeek(db, MON))!;
    await commitSlots(db, store, [{ date: WED, dayId: null, short: false }, { date: '2026-12-17', dayId: w.days[1]!.id, short: false }]);
    const d = await loadDraft(db, original);
    d.days[0]!.exercises[0]!.sets = 4;
    await saveProgram(db, store, d, WED);
    expect((await loadWeek(db, MON))!.overrides).toHaveLength(2);
    d.days[2]!.weekday = 5;
    await saveProgram(db, store, d, WED);
    expect((await loadWeek(db, MON))!.overrides).toEqual([]);
  });

  it('says what is wrong, and saves nothing', async () => {
    const bad = (f: (d: ProgramDraft) => void) => { const d = mine(); f(d); return draftProblem(d); };
    expect(draftProblem(mine())).toBeNull();
    expect(bad((d) => (d.name = ' '))).toMatch(/name/);
    expect(bad((d) => (d.days = []))).toMatch(/training day/);
    expect(bad((d) => (d.days[0]!.weekday = 1))).toMatch(/weekday/);
    expect(bad((d) => (d.days[0]!.exercises = []))).toBe('Add an exercise to Arms (Sat).');
    expect(bad((d) => d.days[1]!.exercises.push(ex('Leg_Press')))).toMatch(/twice/);
    expect(bad((d) => (d.days[0]!.exercises[0]!.repMin = 20))).toMatch(/reps/);
    expect(bad((d) => (d.days[0]!.exercises[0]!.sets = 0))).toMatch(/sets/);
    await expect(saveProgram(db, store, { ...mine(), name: '' }, MON)).rejects.toThrow();
    expect(await listPrograms(db)).toHaveLength(1);
  });
});

describe('switchProgram', () => {
  it('leaves exactly one active, even when setup left duplicates, and Train shows the new plan', async () => {
    await saveOnboarding(store, answers, MON, clock); // a second active program, as after a reinstall
    const id = await saveProgram(db, store, mine(), MON);
    await switchProgram(db, store, id, MON);
    expect(await db.all('SELECT id FROM programs WHERE active = 1')).toEqual([{ id }]);
    expect((await loadWeek(db, MON))!.days.map((d) => d.name)).toEqual(['Legs', 'Arms']);
    await switchProgram(db, store, original, MON);
    expect((await loadWeek(db, MON))!.days).toHaveLength(3);
  });

  it('clears moved days from today on and keeps earlier ones', async () => {
    const w = (await loadWeek(db, MON))!;
    await commitSlots(db, store, [{ date: MON, dayId: null, short: false }, { date: '2026-12-18', dayId: null, short: false }]);
    const id = await saveProgram(db, store, mine(), WED);
    await switchProgram(db, store, id, WED);
    const after = (await loadWeek(db, MON))!;
    expect(after.overrides.map((o) => o.date)).toEqual([MON]);
    expect(resolveWeek(MON, after.days, after.overrides).filter((s) => s.dayId).map((s) => s.date)).toEqual(['2026-12-15', '2026-12-19']);
    expect(w.days).toHaveLength(3);
  });

  it('keeps the streak built on the program before it', async () => {
    const days = (await loadWeek(db, MON))!.days;
    for (const [i, date] of ['2026-11-30', '2026-12-02', '2026-12-04', '2026-12-07', '2026-12-09', '2026-12-11'].entries()) {
      await store.insert('sessions', { date, program_day_id: days[i % 3]!.id, name: 'x', started_at: 0, ended_at: 1, status: 'done' });
    }
    const id = await saveProgram(db, store, await draftFromTemplate(db, 'bodypart-5'), MON);
    await switchProgram(db, store, id, MON);
    await removeProgram(db, store, original); // even once the old one is gone
    const p = await loadProgress(db, MON);
    expect(workoutStreak({ today: MON, programStart: p.program!.startedOn, days: p.program!.days, overrides: p.overrides, doneDates: p.doneDates, pastPlans: p.pastPlans }).current).toBe(2);
  });
});

describe('removeProgram', () => {
  it('refuses the current program and removes another', async () => {
    await expect(removeProgram(db, store, original)).rejects.toThrow(/current/);
    const id = await saveProgram(db, store, mine(), MON);
    await removeProgram(db, store, id);
    expect(await listPrograms(db)).toHaveLength(1);
  });
});

describe('draftFromTemplate', () => {
  it('gives a draft that can be saved, for every built-in program', async () => {
    for (const t of templates) expect(draftProblem(await draftFromTemplate(db, t.id)), t.id).toBeNull();
  });
});

describe('the exercise picker', () => {
  it('finds by name, equipment and muscle, well-known exercises first', async () => {
    const lib = await loadLibrary(db);
    expect(lib.length).toBeGreaterThan(500);
    expect(searchLibrary(lib, 'bench', 'chest', WELL_KNOWN)[0]!.name).toMatch(/Bench Press/);
    expect(searchLibrary(lib, 'dumb curl', null, WELL_KNOWN).every((e) => e.equipment === 'dumbbell' || /dumb/i.test(e.name))).toBe(true);
    expect(searchLibrary(lib, '', 'legs', WELL_KNOWN).every((e) => !e.primary.includes('chest'))).toBe(true);
    expect(searchLibrary(lib, 'zzzz', null, WELL_KNOWN)).toEqual([]);
  });
});
