import type { Store } from '../db/store';
import type { Db } from '../db/types';
import type { Units } from '../units/convert';

export interface Settings {
  id: string;
  goal: 'lose' | 'maintain' | 'gain';
  paceKgPerWeek: number;
  goalKg: number | null;
  kcal: number | null;
  protein: number | null;
  stepsTarget: number;
  defaultRestS: number;
  units: Units;
  activity: 'sedentary' | 'light' | 'moderate' | 'active' | null;
  sex: 'male' | 'female' | null;
  birthDate: string | null;
  heightCm: number | null;
  /** 'HH:MM', or null when workout reminders are off. */
  reminderTime: string | null;
  programName: string | null;
}

export const DEFAULT_STEPS_TARGET = 5000;

interface Row {
  id: string;
  goal: string | null;
  pace_kg_per_week: number | null;
  goal_weight_kg: number | null;
  kcal_target: number | null;
  protein_g_target: number | null;
  steps_target: number | null;
  default_rest_s: number;
  units: string;
  activity_level: string | null;
  sex: string | null;
  birth_date: string | null;
  height_cm: number | null;
  reminder_time: string | null;
}

export async function loadSettings(db: Db): Promise<Settings | null> {
  const [p] = await db.all<Row>(
    `SELECT id, goal, pace_kg_per_week, goal_weight_kg, kcal_target, protein_g_target, steps_target, default_rest_s, units, activity_level, sex, birth_date, height_cm, reminder_time
       FROM profile WHERE deleted = 0 AND onboarded_at IS NOT NULL LIMIT 1`,
  );
  if (!p) return null;
  const [prog] = await db.all<{ name: string }>('SELECT name FROM programs WHERE deleted = 0 AND active = 1 ORDER BY updated_at DESC, id DESC LIMIT 1');
  return {
    id: p.id,
    goal: (p.goal ?? 'maintain') as Settings['goal'],
    paceKgPerWeek: p.pace_kg_per_week ?? 0,
    goalKg: p.goal_weight_kg,
    kcal: p.kcal_target,
    protein: p.protein_g_target,
    stepsTarget: p.steps_target ?? DEFAULT_STEPS_TARGET,
    defaultRestS: p.default_rest_s,
    units: p.units === 'imperial' ? 'imperial' : 'metric',
    activity: p.activity_level as Settings['activity'],
    sex: p.sex as Settings['sex'],
    birthDate: p.birth_date,
    heightCm: p.height_cm,
    reminderTime: p.reminder_time,
    programName: prog?.name ?? null,
  };
}

export interface SettingsPatch {
  goal?: Settings['goal'];
  paceKgPerWeek?: number;
  goalKg?: number | null;
  kcal?: number;
  protein?: number;
  stepsTarget?: number;
  defaultRestS?: number;
  units?: Units;
  reminderTime?: string | null;
}

const between = (n: number, lo: number, hi: number) => Number.isFinite(n) && n >= lo && n <= hi;

/** Validates and saves changed settings on the profile. A maintain goal clears the goal weight and pace. */
export async function saveSettings(store: Store, profileId: string, patch: SettingsPatch): Promise<void> {
  const row: Record<string, string | number | null> = {};
  if (patch.kcal !== undefined) {
    if (!between(patch.kcal, 800, 6000)) throw new Error('calories must be 800 to 6000');
    row.kcal_target = Math.round(patch.kcal);
  }
  if (patch.protein !== undefined) {
    if (!between(patch.protein, 0, 500)) throw new Error('protein must be 0 to 500 g');
    row.protein_g_target = Math.round(patch.protein);
  }
  if (patch.stepsTarget !== undefined) {
    if (!between(patch.stepsTarget, 1000, 50_000)) throw new Error('steps target must be 1,000 to 50,000');
    row.steps_target = Math.round(patch.stepsTarget);
  }
  if (patch.defaultRestS !== undefined) {
    if (!Number.isInteger(patch.defaultRestS) || !between(patch.defaultRestS, 15, 600)) throw new Error('rest must be a whole number of seconds from 15 to 600');
    row.default_rest_s = patch.defaultRestS;
  }
  if (patch.units !== undefined) {
    if (patch.units !== 'metric' && patch.units !== 'imperial') throw new Error('units must be metric or imperial');
    row.units = patch.units;
  }
  if (patch.reminderTime !== undefined) {
    if (patch.reminderTime !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(patch.reminderTime)) throw new Error('reminder time must be HH:MM');
    row.reminder_time = patch.reminderTime;
  }
  if (patch.goal !== undefined) {
    if (!['lose', 'maintain', 'gain'].includes(patch.goal)) throw new Error('goal must be lose, maintain or gain');
    row.goal = patch.goal;
  }
  if (patch.paceKgPerWeek !== undefined) {
    if (!between(patch.paceKgPerWeek, 0, 2)) throw new Error('pace must be 0 to 2 kg a week');
    row.pace_kg_per_week = patch.paceKgPerWeek;
  }
  if (patch.goalKg !== undefined) {
    if (patch.goalKg !== null && !between(patch.goalKg, 30, 300)) throw new Error('goal weight must be 30 to 300 kg');
    row.goal_weight_kg = patch.goalKg;
  }
  if (patch.goal === 'maintain') {
    row.goal_weight_kg = null;
    row.pace_kg_per_week = 0;
  }
  if (Object.keys(row).length === 0) return;
  await store.update('profile', profileId, row);
}

/** The calorie suggestion the person last said "not now" to, so the same one is not offered again. Stays on this phone. */
export async function dismissedSuggestion(db: Db): Promise<number | null> {
  const [r] = await db.all<{ value: string }>("SELECT value FROM local_state WHERE key = 'dismissed_kcal_suggestion'");
  return r ? Number(r.value) : null;
}

export async function dismissSuggestion(db: Db, kcal: number): Promise<void> {
  await db.run("INSERT INTO local_state (key, value) VALUES ('dismissed_kcal_suggestion', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", [String(kcal)]);
}
