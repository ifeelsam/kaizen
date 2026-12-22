import { addDays, addMonths, localDate, mergeDuplicateActivities, type Nutrition, type OverrideRow, type PlanDay, plansByWeek } from '@fitness/stats';
import type { Db } from '../db/types';
import { dayTotals, loadTargets } from '../food/db';
import type { Slot } from '../food/portions';
import { exerciseLabel } from '../health/exercise';
import { loadSessionRecords } from '../workout/db';
import type { DayActivity, DayMeal, DaySession, DayWeighIn } from './timeline';

/** Local midnight at the start of a 'YYYY-MM-DD' day, in ms. */
const startOfDay = (date: string) => {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).getTime();
};

export interface DayData {
  meals: DayMeal[];
  weighIns: DayWeighIn[];
  sessions: DaySession[];
  /** Workouts done outside this app, read from Health Connect. */
  activities: DayActivity[];
  totals: Nutrition;
  /** Steps for the day, or null when none were recorded (Health Connect arrives in step 10). */
  steps: number | null;
}

export async function loadDay(db: Db, date: string): Promise<DayData> {
  const rows = await db.all<{ id: string; slot: string | null; eaten_at: number; name: string; kcal: number }>(
    `SELECT m.id, m.slot, m.eaten_at, i.name, i.kcal
       FROM meals m JOIN meal_items i ON i.meal_id = m.id AND i.deleted = 0
      WHERE m.deleted = 0 AND m.date = ? ORDER BY m.eaten_at, m.id, i.position`,
    [date],
  );
  const meals: DayMeal[] = [];
  for (const r of rows) {
    let m = meals[meals.length - 1];
    if (!m || m.id !== r.id) meals.push((m = { id: r.id, slot: r.slot as Slot | null, at: r.eaten_at, names: [], kcal: 0 }));
    m.names.push(r.name);
    m.kcal += r.kcal;
  }

  const weighIns = (
    await db.all<{ id: string; measured_at: number; weight_kg: number }>('SELECT id, measured_at, weight_kg FROM weigh_ins WHERE deleted = 0 AND measured_at >= ? AND measured_at < ? ORDER BY measured_at', [startOfDay(date), startOfDay(addDays(date, 1))])
  ).map((w) => ({ id: w.id, at: w.measured_at, kg: w.weight_kg }));

  const sessions = (
    await db.all<{ id: string; name: string; started_at: number; ended_at: number | null }>("SELECT id, name, started_at, ended_at FROM sessions WHERE deleted = 0 AND status = 'done' AND date = ? ORDER BY started_at", [date])
  ).map((s) => ({ id: s.id, at: s.started_at, endedAt: s.ended_at, name: s.name, minutes: s.ended_at ? Math.round((s.ended_at - s.started_at) / 60_000) : 0, sets: 0, records: 0 }));
  for (const s of sessions) {
    const [n] = await db.all<{ n: number }>('SELECT COUNT(*) AS n FROM sets WHERE session_id = ? AND deleted = 0 AND done_at IS NOT NULL', [s.id]);
    s.sets = n?.n ?? 0;
    s.records = (await loadSessionRecords(db, s.id)).length;
  }

  // The same walk can arrive twice from Health Connect: merge the ones that overlap by more than 80%.
  const activities = mergeDuplicateActivities(
    (await db.all<{ id: string; started_at: number; ended_at: number; kind: string; title: string | null }>('SELECT id, started_at, ended_at, kind, title FROM activities WHERE deleted = 0 AND started_at >= ? AND started_at < ? ORDER BY started_at', [startOfDay(date), startOfDay(addDays(date, 1))])).map((a) => ({ id: a.id, kind: a.kind, title: a.title, startedAt: a.started_at, endedAt: a.ended_at })),
  ).map((a) => ({ id: a.id, at: a.startedAt, title: exerciseLabel(a.kind, a.title), minutes: Math.max(1, Math.round((a.endedAt - a.startedAt) / 60_000)) }));

  const [steps] = await db.all<{ steps: number }>('SELECT steps FROM daily_steps WHERE deleted = 0 AND date = ?', [date]);
  return { meals, weighIns, sessions, activities, totals: await dayTotals(db, date), steps: steps?.steps ?? null };
}

/** Calories, protein and steps for each of the seven days from `weekStart`. */
export async function loadWeekRings(db: Db, weekStart: string): Promise<{ date: string; kcal: number; protein: number; steps: number }[]> {
  const end = addDays(weekStart, 6);
  const food = await db.all<{ date: string; kcal: number; p: number }>(
    `SELECT m.date, SUM(i.kcal) kcal, SUM(i.protein_g) p FROM meals m JOIN meal_items i ON i.meal_id = m.id AND i.deleted = 0
      WHERE m.deleted = 0 AND m.date BETWEEN ? AND ? GROUP BY m.date`,
    [weekStart, end],
  );
  const steps = await db.all<{ date: string; steps: number }>('SELECT date, steps FROM daily_steps WHERE deleted = 0 AND date BETWEEN ? AND ?', [weekStart, end]);
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(weekStart, i);
    const f = food.find((x) => x.date === date);
    return { date, kcal: Math.round((f?.kcal ?? 0) * 10) / 10, protein: Math.round((f?.p ?? 0) * 10) / 10, steps: steps.find((s) => s.date === date)?.steps ?? 0 };
  });
}

export interface ProgressData {
  weighings: { date: string; weightKg: number }[];
  profile: { id: string; sex: 'male' | 'female' | null; goal: 'lose' | 'maintain' | 'gain'; paceKgPerWeek: number; goalKg: number | null; kcal: number | null; protein: number | null; stepsTarget: number } | null;
  program: { startedOn: string; days: PlanDay[] } | null;
  overrides: OverrideRow[];
  doneDates: string[];
  /** The plan of each past week, from the program trained that week, so changing program keeps the streak. */
  pastPlans: Record<string, PlanDay[]>;
  /** Dates with at least one meal in the last 7 days. */
  mealDates: string[];
  /** Calories eaten each day for the last 35 days (days with food only), for the adaptive target. */
  foodDays: { date: string; kcal: number }[];
}

async function loadOverridesAll(db: Db): Promise<OverrideRow[]> {
  return (await db.all<{ id: string; date: string; program_day_id: string | null; is_rest: number; short: number }>('SELECT id, date, program_day_id, is_rest, short FROM schedule_overrides WHERE deleted = 0 ORDER BY date')).map((r) => ({ id: r.id, date: r.date, dayId: r.program_day_id, isRest: r.is_rest === 1, short: r.short === 1 }));
}

/** Everything the Progress tab works its numbers out from. The numbers themselves are computed by the stats package. */
export async function loadProgress(db: Db, today: string): Promise<ProgressData> {
  const weighings = (await db.all<{ measured_at: number; weight_kg: number }>('SELECT measured_at, weight_kg FROM weigh_ins WHERE deleted = 0 ORDER BY measured_at')).map((w) => ({ date: localDate(new Date(w.measured_at)), weightKg: w.weight_kg }));

  const [p] = await db.all<{ id: string; sex: string | null; goal: string | null; pace_kg_per_week: number | null; goal_weight_kg: number | null }>('SELECT id, sex, goal, pace_kg_per_week, goal_weight_kg FROM profile WHERE deleted = 0 AND onboarded_at IS NOT NULL LIMIT 1');
  const targets = await loadTargets(db);
  const profile = p ? { id: p.id, sex: (p.sex === 'male' || p.sex === 'female' ? p.sex : null) as 'male' | 'female' | null, goal: (p.goal ?? 'maintain') as 'lose' | 'maintain' | 'gain', paceKgPerWeek: p.pace_kg_per_week ?? 0, goalKg: p.goal_weight_kg, kcal: targets.kcal, protein: targets.protein, stepsTarget: targets.steps } : null;

  const [prog] = await db.all<{ id: string; started_on: string }>('SELECT id, started_on FROM programs WHERE deleted = 0 AND active = 1 ORDER BY id LIMIT 1');
  const days = prog ? await db.all<PlanDay>('SELECT id, weekday FROM program_days WHERE program_id = ? AND deleted = 0 ORDER BY position', [prog.id]) : [];
  const done = await db.all<{ date: string; dayId: string | null }>("SELECT date, program_day_id AS dayId FROM sessions WHERE deleted = 0 AND status = 'done' ORDER BY date");
  const doneDates = done.map((r) => r.date);
  const dayProgram: Record<string, string> = {};
  const plans: Record<string, PlanDay[]> = {};
  for (const d of await db.all<PlanDay & { programId: string }>('SELECT id, weekday, program_id AS programId FROM program_days WHERE deleted = 0 ORDER BY position')) {
    dayProgram[d.id] = d.programId;
    (plans[d.programId] ??= []).push({ id: d.id, weekday: d.weekday });
  }
  const pastPlans = plansByWeek(done, dayProgram, plans);
  const mealDates = (await db.all<{ date: string }>('SELECT DISTINCT m.date FROM meals m JOIN meal_items i ON i.meal_id = m.id AND i.deleted = 0 WHERE m.deleted = 0 AND m.date BETWEEN ? AND ? ORDER BY m.date', [addDays(today, -6), today])).map((r) => r.date);

  const foodDays = await db.all<{ date: string; kcal: number }>(
    `SELECT m.date, SUM(i.kcal) AS kcal FROM meals m JOIN meal_items i ON i.meal_id = m.id AND i.deleted = 0
      WHERE m.deleted = 0 AND m.date BETWEEN ? AND ? GROUP BY m.date ORDER BY m.date`,
    [addDays(today, -34), today],
  );

  return { weighings, profile, program: prog ? { startedOn: prog.started_on, days } : null, overrides: await loadOverridesAll(db), doneDates, pastPlans, mealDates, foodDays };
}

export interface HistoryMonth {
  sessions: { id: string; date: string; name: string; minutes: number; volumeKg: number }[];
  /** The program days (with names) and every override, so future days can show what is planned. */
  days: (PlanDay & { name: string })[];
  overrides: OverrideRow[];
}

export async function loadHistoryMonth(db: Db, monthStart: string): Promise<HistoryMonth> {
  const last = addDays(addMonths(monthStart, 1), -1);
  const rows = await db.all<{ id: string; date: string; name: string; started_at: number; ended_at: number | null }>(
    "SELECT id, date, name, started_at, ended_at FROM sessions WHERE deleted = 0 AND status = 'done' AND date BETWEEN ? AND ? ORDER BY started_at",
    [monthStart, last],
  );
  const vol = await db.all<{ session_id: string; kg: number }>(
    `SELECT s.session_id, SUM(s.weight_kg * s.reps) kg FROM sets s JOIN sessions x ON x.id = s.session_id AND x.deleted = 0 AND x.status = 'done' AND x.date BETWEEN ? AND ?
      WHERE s.deleted = 0 AND s.done_at IS NOT NULL AND s.is_warmup = 0 GROUP BY s.session_id`,
    [monthStart, last],
  );
  const [prog] = await db.all<{ id: string }>('SELECT id FROM programs WHERE deleted = 0 AND active = 1 ORDER BY id LIMIT 1');
  const days = prog ? await db.all<PlanDay & { name: string }>('SELECT id, weekday, name FROM program_days WHERE program_id = ? AND deleted = 0 ORDER BY position', [prog.id]) : [];
  return {
    sessions: rows.map((r) => ({ id: r.id, date: r.date, name: r.name, minutes: r.ended_at ? Math.round((r.ended_at - r.started_at) / 60_000) : 0, volumeKg: vol.find((v) => v.session_id === r.id)?.kg ?? 0 })),
    days,
    overrides: prog ? await loadOverridesAll(db) : [],
  };
}
