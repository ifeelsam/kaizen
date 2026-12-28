import { templates } from '@fitness/data';
import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../db/migrate';
import { createStore, type Store } from '../db/store';
import { memoryDb } from '../db/testDb';
import type { Db } from '../db/types';
import { isOnboarded, saveOnboarding, type Answers } from './save';

let db: Db;
let store: Store;
const NOW = Date.UTC(2026, 11, 14, 9, 0, 0);

const answers: Answers = {
  weightKg: 80,
  goal: 'lose',
  goalWeightKg: 74,
  paceKgPerWeek: 0.5,
  kcalTarget: 2210,
  proteinG: 160,
  stepsTarget: 8000,
  units: 'metric',
  experience: 'beginner',
  daysPerWeek: 3,
  minutesPerSession: 60,
  equipment: 'gym',
  templateId: 'fullbody-3',
  weekdays: [0, 2, 4],
  startWeekday: 2,
  reminderTime: '07:30',
};

const all = <T>(sql: string, p: (string | number)[] = []) => db.all<T>(sql, p);

beforeEach(async () => {
  db = memoryDb();
  await migrate(db);
  store = createStore(db, { now: () => NOW });
});

describe('every program template', () => {
  it('saves as a program with its days and at least 3 exercises a day, for each equipment choice', async () => {
    for (const tpl of templates) {
      for (const equipment of ['gym', 'dumbbells', 'bodyweight'] as const) {
        const d = memoryDb();
        await migrate(d);
        const s = createStore(d, { now: () => NOW });
        await saveOnboarding(s, { ...answers, daysPerWeek: tpl.daysPerWeek, templateId: tpl.id, weekdays: tpl.weekdays, startWeekday: tpl.weekdays[0]!, equipment }, '2026-12-14', NOW);
        const days = await d.all<{ id: string; name: string }>('SELECT id, name FROM program_days ORDER BY position');
        expect(days.map((x) => x.name), `${tpl.id} ${equipment}`).toEqual(tpl.days.map((x) => x.name));
        for (const day of days) {
          const [n] = await d.all<{ n: number }>('SELECT COUNT(*) AS n FROM program_day_exercises WHERE program_day_id = ? AND deleted = 0', [day.id]);
          expect(n!.n, `${tpl.id} ${equipment} ${day.name}`).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });
});

describe('isOnboarded', () => {
  it('is false on a fresh database and true after saving', async () => {
    expect(await isOnboarded(db)).toBe(false);
    await saveOnboarding(store, answers, '2026-12-14', NOW);
    expect(await isOnboarded(db)).toBe(true);
  });

  it('is false if the only profile has no onboarded_at or was deleted', async () => {
    const id = await store.insert('profile', { sex: 'male' });
    expect(await isOnboarded(db)).toBe(false);
    await store.update('profile', id, { onboarded_at: NOW });
    expect(await isOnboarded(db)).toBe(true);
    await store.remove('profile', id);
    expect(await isOnboarded(db)).toBe(false);
  });
});

describe('saveOnboarding', () => {
  it('stores the profile with targets, settings defaults and the goal weight', async () => {
    await saveOnboarding(store, answers, '2026-12-14', NOW);
    const [p] = await all<Record<string, unknown>>('SELECT * FROM profile');
    expect(p).toMatchObject({
      goal: 'lose', pace_kg_per_week: 0.5, goal_weight_kg: 74, steps_target: 8000, sex: null, birth_date: null, height_cm: null, activity_level: null,
      kcal_target: 2210, protein_g_target: 160, experience: 'beginner', days_per_week: 3, minutes_per_session: 60,
      equipment: 'gym', reminder_time: '07:30', onboarded_at: NOW, default_rest_s: 90, units: 'metric',
    });
  });

  it('training only: no weight, no targets, no weigh-in, but the goal and the program are saved', async () => {
    await saveOnboarding(store, { ...answers, weightKg: null, goalWeightKg: null, paceKgPerWeek: 0, kcalTarget: null, proteinG: null, stepsTarget: null }, '2026-12-14', NOW);
    const [p] = await all<Record<string, unknown>>('SELECT * FROM profile');
    expect(p).toMatchObject({ goal: 'lose', goal_weight_kg: null, kcal_target: null, protein_g_target: null, steps_target: null, days_per_week: 3 });
    expect(await all('SELECT 1 FROM weigh_ins')).toEqual([]);
    expect((await all('SELECT 1 FROM program_days')).length).toBe(3);
  });

  it('keeps the chosen unit', async () => {
    await saveOnboarding(store, { ...answers, units: 'imperial' }, '2026-12-14', NOW);
    expect(await all('SELECT units FROM profile')).toEqual([{ units: 'imperial' }]);
  });

  it('rests the training days that come before the first workout', async () => {
    // Monday the 14th, first workout on Friday: this Monday and Wednesday are off, next Monday is not.
    await saveOnboarding(store, { ...answers, startWeekday: 4 }, '2026-12-14', NOW);
    expect(await all('SELECT date, is_rest, program_day_id FROM schedule_overrides ORDER BY date')).toEqual([
      { date: '2026-12-14', is_rest: 1, program_day_id: null },
      { date: '2026-12-16', is_rest: 1, program_day_id: null },
    ]);
  });

  it('rests nothing when the first workout is the next training day, across a week end too', async () => {
    await saveOnboarding(store, { ...answers, startWeekday: 0 }, '2026-12-19', NOW); // Saturday, starts Monday
    expect(await all('SELECT 1 FROM schedule_overrides')).toEqual([]);
  });

  it('records the first weigh-in in kg', async () => {
    await saveOnboarding(store, answers, '2026-12-14', NOW);
    expect(await all('SELECT measured_at, weight_kg, source FROM weigh_ins')).toEqual([{ measured_at: NOW, weight_kg: 80, source: 'manual' }]);
  });

  it('copies the template into the user program, starting on the chosen day', async () => {
    await saveOnboarding(store, answers, '2026-12-14', NOW);
    const t = templates.find((x) => x.id === 'fullbody-3')!;
    const [prog] = await all<{ template_id: string; template_version: number; name: string; started_on: string; active: number }>('SELECT * FROM programs');
    expect(prog).toMatchObject({ template_id: 'fullbody-3', template_version: t.version, name: t.name, started_on: '2026-12-14', active: 1 });
    const days = await all<{ position: number; name: string; weekday: number }>('SELECT position, name, weekday FROM program_days ORDER BY position');
    expect(days.map((d) => d.weekday)).toEqual([2, 4, 0]); // starts Wednesday, wraps to Monday
    expect(days.map((d) => d.name)).toEqual(t.days.map((d) => d.name));
    const first = await all<{ exercise_id: string; target_sets: number; rep_min: number; rep_max: number }>(
      'SELECT e.* FROM program_day_exercises e JOIN program_days d ON d.id = e.program_day_id WHERE d.position = 0 ORDER BY e.position',
    );
    expect(first[0]).toMatchObject({ exercise_id: 'Barbell_Squat', target_sets: 3, rep_min: 6, rep_max: 10, step_kg: 5 });
  });

  it('queues everything it wrote in the outbox', async () => {
    await saveOnboarding(store, answers, '2026-12-14', NOW);
    const rows = (t: string) => all<{ n: number }>(`SELECT count(*) n FROM ${t}`).then((r) => r[0]!.n);
    const expected = (await rows('profile')) + (await rows('weigh_ins')) + (await rows('programs')) + (await rows('program_days')) + (await rows('program_day_exercises')) + (await rows('schedule_overrides'));
    expect(await rows('outbox')).toBe(expected);
  });

  it('writes nothing if the answers are inconsistent', async () => {
    await expect(saveOnboarding(store, { ...answers, weekdays: [0, 2] }, '2026-12-14', NOW)).rejects.toThrow(/3 training days/);
    await expect(saveOnboarding(store, { ...answers, templateId: 'nope' }, '2026-12-14', NOW)).rejects.toThrow(/template/);
    for (const t of ['profile', 'weigh_ins', 'programs', 'outbox']) expect(await all(`SELECT 1 FROM ${t}`), t).toEqual([]);
  });

  it('leaves no half-saved state if a write fails part way', async () => {
    const flaky: Db = { ...db, run: (sql, p) => (sql.includes('INSERT INTO program_day_exercises') ? Promise.reject(new Error('disk full')) : db.run(sql, p)) };
    await expect(saveOnboarding(createStore(flaky, { now: () => NOW }), answers, '2026-12-14', NOW)).rejects.toThrow('disk full');
    for (const t of ['profile', 'weigh_ins', 'programs', 'program_days', 'program_day_exercises', 'outbox']) expect(await all(`SELECT 1 FROM ${t}`), t).toEqual([]);
    expect(await isOnboarded(db)).toBe(false);
  });

  it.each([
    ['weight not a number', { weightKg: Infinity }, /weight/],
    ['steps absurd', { stepsTarget: 5 }, /steps/],
    ['unknown unit', { units: 'stone' as never }, /units/],
    ['a goal weight with no weight', { weightKg: null }, /weight/],
    ['a start day that is not a training day', { startWeekday: 5 }, /start/],
    ['calories absurd', { kcalTarget: 100 }, /calories/],
    ['protein negative', { proteinG: -5 }, /protein/],
    ['lose goal above current weight', { goalWeightKg: 85 }, /goal weight/],
    ['gain goal below current weight', { goal: 'gain', goalWeightKg: 70 }, /goal weight/],
    ['lose goal with no goal weight', { goalWeightKg: null }, /goal weight/],
    ['bad reminder time', { reminderTime: '7:30pm' }, /reminder/],
    ['one day a week', { daysPerWeek: 1 }, /days/],
  ] as [string, Partial<Answers>, RegExp][])('rejects %s before writing anything', async (_n, patch, msg) => {
    await expect(saveOnboarding(store, { ...answers, ...patch }, '2026-12-14', NOW)).rejects.toThrow(msg);
    expect(await all('SELECT 1 FROM outbox')).toEqual([]);
  });

  it('keeps goal weight empty for a maintain goal', async () => {
    await saveOnboarding(store, { ...answers, goal: 'maintain', goalWeightKg: null, paceKgPerWeek: 0 }, '2026-12-14', NOW);
    const [p] = await all<{ goal_weight_kg: number | null }>('SELECT goal_weight_kg FROM profile');
    expect(p!.goal_weight_kg).toBeNull();
  });
});
