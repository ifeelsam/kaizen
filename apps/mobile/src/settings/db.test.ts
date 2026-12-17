import { catalogVersion, exercises, foods } from '@fitness/data';
import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../db/migrate';
import { seedCatalog } from '../db/seed';
import { createStore, type Store } from '../db/store';
import { memoryDb } from '../db/testDb';
import type { Db } from '../db/types';
import { saveOnboarding, type Answers } from '../onboarding/save';
import { dismissedSuggestion, dismissSuggestion, loadSettings, saveSettings } from './db';

const NOW = new Date(2026, 11, 14, 9).getTime();
const answers: Answers = {
  sex: 'male', ageYears: 30, heightCm: 180, weightKg: 80, goal: 'lose', goalWeightKg: 74, paceKgPerWeek: 0.5, activity: 'moderate',
  kcalTarget: 2210, proteinG: 160, experience: 'beginner', daysPerWeek: 3, minutesPerSession: 60, equipment: 'gym', templateId: 'fullbody-3', weekdays: [0, 2, 4], startWeekday: 0, reminderTime: null,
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

describe('loadSettings', () => {
  it('is null before onboarding', async () => {
    expect(await loadSettings(db)).toBeNull();
  });

  it('reads the profile, with defaults for what was never set, and the program name', async () => {
    await saveOnboarding(store, answers, '2026-12-14', NOW);
    expect(await loadSettings(db)).toMatchObject({
      goal: 'lose', paceKgPerWeek: 0.5, goalKg: 74, kcal: 2210, protein: 160, stepsTarget: 5000, defaultRestS: 90, units: 'metric',
      activity: 'moderate', sex: 'male', heightCm: 180, birthDate: '1996-07-01', programName: 'Full body × 3',
    });
  });
});

describe('the workout reminder setting', () => {
  it('is read from onboarding, and can be changed, turned off and back on', async () => {
    await saveOnboarding(store, { ...answers, reminderTime: '07:30' }, '2026-12-14', NOW);
    const s = (await loadSettings(db))!;
    expect(s.reminderTime).toBe('07:30');
    await saveSettings(store, s.id, { reminderTime: '18:30' });
    expect((await loadSettings(db))!.reminderTime).toBe('18:30');
    await saveSettings(store, s.id, { reminderTime: null });
    expect((await loadSettings(db))!.reminderTime).toBeNull();
  });

  it('refuses a time that is not HH:MM', async () => {
    await saveOnboarding(store, answers, '2026-12-14', NOW);
    const s = (await loadSettings(db))!;
    for (const bad of ['7:30', '25:00', '12:60', 'noon', '']) await expect(saveSettings(store, s.id, { reminderTime: bad })).rejects.toThrow(/HH:MM/);
  });
});

describe('saveSettings', () => {
  let id: string;
  beforeEach(async () => {
    await saveOnboarding(store, answers, '2026-12-14', NOW);
    id = (await loadSettings(db))!.id;
  });

  it('saves each setting, and queues the profile for sync', async () => {
    await db.run('DELETE FROM outbox');
    await saveSettings(store, id, { kcal: 2400, protein: 170, stepsTarget: 8000, defaultRestS: 120, units: 'imperial' });
    expect(await loadSettings(db)).toMatchObject({ kcal: 2400, protein: 170, stepsTarget: 8000, defaultRestS: 120, units: 'imperial' });
    expect(await all("SELECT row_id FROM outbox WHERE table_name = 'profile'")).toEqual([{ row_id: id }]);
  });

  it('changes the goal, and a maintain goal drops the goal weight and pace', async () => {
    await saveSettings(store, id, { goal: 'gain', goalKg: 85, paceKgPerWeek: 0.25 });
    expect(await loadSettings(db)).toMatchObject({ goal: 'gain', goalKg: 85, paceKgPerWeek: 0.25 });
    await saveSettings(store, id, { goal: 'maintain' });
    expect(await loadSettings(db)).toMatchObject({ goal: 'maintain', goalKg: null, paceKgPerWeek: 0 });
  });

  it('does nothing for an empty change', async () => {
    await db.run('DELETE FROM outbox');
    await saveSettings(store, id, {});
    expect(await all('SELECT 1 FROM outbox')).toEqual([]);
  });

  it.each([
    ['calories too low', { kcal: 500 }, /calories/],
    ['calories not a number', { kcal: Number.NaN }, /calories/],
    ['protein negative', { protein: -1 }, /protein/],
    ['steps target tiny', { stepsTarget: 10 }, /steps/],
    ['rest under 15 seconds', { defaultRestS: 5 }, /rest/],
    ['rest over 10 minutes', { defaultRestS: 900 }, /rest/],
    ['rest not whole', { defaultRestS: 90.5 }, /rest/],
    ['unknown units', { units: 'stone' as never }, /units/],
    ['unknown goal', { goal: 'bulk' as never }, /goal/],
    ['pace too fast', { paceKgPerWeek: 3 }, /pace/],
    ['goal weight silly', { goalKg: 5 }, /goal weight/],
  ] as [string, Record<string, unknown>, RegExp][])('rejects %s and changes nothing', async (_n, patch, msg) => {
    const before = await loadSettings(db);
    await expect(saveSettings(store, id, patch as never)).rejects.toThrow(msg);
    expect(await loadSettings(db)).toEqual(before);
  });

  it('refuses an unknown profile', async () => {
    await expect(saveSettings(store, 'nope', { kcal: 2000 })).rejects.toThrow(/not found/);
  });
});

describe('dismissing a target suggestion', () => {
  it('remembers which suggestion you said "not now" to', async () => {
    expect(await dismissedSuggestion(db)).toBeNull();
    await dismissSuggestion(db, 2000);
    expect(await dismissedSuggestion(db)).toBe(2000);
    await dismissSuggestion(db, 2150); // a later, different one replaces it
    expect(await dismissedSuggestion(db)).toBe(2150);
  });

  it('is not synced: it stays on this phone', async () => {
    await dismissSuggestion(db, 2000);
    expect(await all('SELECT 1 FROM outbox')).toEqual([]);
  });
});
