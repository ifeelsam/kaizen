import { assignWeekdays, buildProgram, moves, templates, type Equipment } from '@fitness/data';
import { addDays, weekdayOf, type Goal } from '@fitness/stats';
import type { Store } from '../db/store';
import type { Db } from '../db/types';
import type { Units } from '../units/convert';

export type Experience = 'beginner' | 'intermediate' | 'advanced';

/** Everything onboarding asks. Weights are kg: units are converted only for display. */
export interface Answers {
  /** Null when nutrition is not tracked: then there is no goal weight and no targets either. */
  weightKg: number | null;
  goal: Goal;
  goalWeightKg: number | null;
  paceKgPerWeek: number;
  kcalTarget: number | null;
  proteinG: number | null;
  stepsTarget: number | null;
  units: Units;
  experience: Experience;
  daysPerWeek: number;
  minutesPerSession: number;
  equipment: Equipment;
  templateId: string;
  /** The weekdays (0 = Monday) the sessions go on. */
  weekdays: number[];
  /** Which of those weekdays the first session is on. */
  startWeekday: number;
  /** 'HH:MM', or null for no reminder. */
  reminderTime: string | null;
}

export async function isOnboarded(db: Db): Promise<boolean> {
  return (await db.all('SELECT 1 FROM profile WHERE deleted = 0 AND onboarded_at IS NOT NULL LIMIT 1')).length > 0;
}

/** Days from `today` to the next `weekday` (0 = Monday); 0 when that is today. */
export const daysUntil = (weekday: number, today: string) => (weekday - weekdayOf(today) + 7) % 7;

const between = (n: number, lo: number, hi: number) => Number.isFinite(n) && n >= lo && n <= hi;

function validate(a: Answers) {
  if (a.weightKg !== null) {
    if (!between(a.weightKg, 30, 300)) throw new Error('weight must be 30 to 300 kg');
    if (a.goal !== 'maintain') {
      const ok = a.goalWeightKg !== null && between(a.goalWeightKg, 30, 300) && (a.goal === 'lose' ? a.goalWeightKg < a.weightKg : a.goalWeightKg > a.weightKg);
      if (!ok) throw new Error(`goal weight must be ${a.goal === 'lose' ? 'below' : 'above'} your weight`);
    }
  } else if (a.goalWeightKg !== null) throw new Error('a goal weight needs your weight');
  if (!between(a.paceKgPerWeek, 0, 2)) throw new Error('pace must be 0 to 2 kg a week');
  if (a.kcalTarget !== null && !between(a.kcalTarget, 800, 6000)) throw new Error('calories must be 800 to 6000');
  if (a.proteinG !== null && !between(a.proteinG, 0, 500)) throw new Error('protein must be 0 to 500 g');
  if (a.stepsTarget !== null && !between(a.stepsTarget, 1000, 50_000)) throw new Error('steps must be 1,000 to 50,000');
  if (a.units !== 'metric' && a.units !== 'imperial') throw new Error('units must be metric or imperial');
  if (!between(a.daysPerWeek, 2, 6)) throw new Error('days a week must be 2 to 6');
  if (!between(a.minutesPerSession, 15, 180)) throw new Error('session length must be 15 to 180 minutes');
  if (a.reminderTime !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(a.reminderTime)) throw new Error('reminder time must be HH:MM');
}

/** Writes the profile, first weigh-in and the user's copy of the chosen program in one transaction. */
export async function saveOnboarding(store: Store, a: Answers, today: string, nowMs: number): Promise<void> {
  validate(a);
  const template = templates.find((t) => t.id === a.templateId);
  if (!template) throw new Error(`unknown template ${a.templateId}`);
  if (a.weekdays.length !== template.daysPerWeek) throw new Error(`${template.name} needs ${template.daysPerWeek} training days`);
  if (!a.weekdays.includes(a.startWeekday)) throw new Error('the start day must be one of the training days');
  const weekdays = assignWeekdays(a.weekdays, a.startWeekday);
  const days = buildProgram(template, a.equipment, a.minutesPerSession, moves);
  // Training days before the chosen first workout are rest days, or the plan would start before it.
  const resting = Array.from({ length: daysUntil(a.startWeekday, today) }, (_, i) => addDays(today, i)).filter((d) => weekdays.includes(weekdayOf(d)));

  await store.batch(async (tx) => {
    await tx.insert('profile', {
      goal: a.goal,
      pace_kg_per_week: a.paceKgPerWeek,
      goal_weight_kg: a.goal === 'maintain' ? null : a.goalWeightKg,
      kcal_target: a.kcalTarget,
      protein_g_target: a.proteinG,
      steps_target: a.stepsTarget,
      units: a.units,
      experience: a.experience,
      days_per_week: a.daysPerWeek,
      minutes_per_session: a.minutesPerSession,
      equipment: a.equipment,
      reminder_time: a.reminderTime,
      onboarded_at: nowMs,
    });
    if (a.weightKg !== null) await tx.insert('weigh_ins', { measured_at: nowMs, weight_kg: a.weightKg, source: 'manual' });
    for (const date of resting) await tx.insert('schedule_overrides', { date, program_day_id: null, is_rest: 1, short: 0 });
    const programId = await tx.insert('programs', { template_id: template.id, template_version: template.version, name: template.name, started_on: today, active: 1 });
    for (const [i, day] of days.entries()) {
      const dayId = await tx.insert('program_days', { program_id: programId, position: i, name: day.name, weekday: weekdays[i]! });
      for (const [j, e] of day.exercises.entries()) {
        await tx.insert('program_day_exercises', { program_day_id: dayId, position: j, exercise_id: e.exerciseId, target_sets: e.sets, rep_min: e.repMin, rep_max: e.repMax, step_kg: e.stepKg });
      }
    }
  });
}
