import { addDays, overrideOps, type OverrideRow, type PlanDay, type Slot } from '@fitness/stats';
import type { Store } from '../db/store';
import type { Db } from '../db/types';

export interface TrainExercise {
  exerciseId: string;
  name: string;
  sets: number;
  repMin: number;
  repMax: number;
  primary: string[];
  secondary: string[];
}

export interface TrainDay extends PlanDay {
  name: string;
  exercises: TrainExercise[];
}

export interface WeekData {
  programName: string;
  weekStart: string;
  days: TrainDay[];
  overrides: OverrideRow[];
  /** Finished sessions this week, by date. */
  done: Record<string, { sessionId: string; minutes: number; volumeKg: number }>;
}

// Several active programs happen when onboarding is done again on a phone whose account already has one (the old data comes back from the server). The oldest (smallest UUIDv7 id) is the one the swaps and the history belong to, so every screen picks it.
/** The active program and everything the Train tab needs for the week starting `weekStart`. Null if there is no program. */
export async function loadWeek(db: Db, weekStart: string): Promise<WeekData | null> {
  const [program] = await db.all<{ id: string; name: string }>('SELECT id, name FROM programs WHERE deleted = 0 AND active = 1 ORDER BY id LIMIT 1');
  if (!program) return null;
  const weekEnd = addDays(weekStart, 6);

  const dayRows = await db.all<{ id: string; name: string; weekday: number | null }>('SELECT id, name, weekday FROM program_days WHERE program_id = ? AND deleted = 0 ORDER BY position', [program.id]);
  const exRows = await db.all<{ program_day_id: string; exercise_id: string; name: string | null; target_sets: number; rep_min: number; rep_max: number; primary_muscles: string | null; secondary_muscles: string | null }>(
    `SELECT e.program_day_id, e.exercise_id, x.name, e.target_sets, e.rep_min, e.rep_max, x.primary_muscles, x.secondary_muscles
       FROM program_day_exercises e
       JOIN program_days d ON d.id = e.program_day_id AND d.program_id = ? AND d.deleted = 0
       LEFT JOIN exercises x ON x.id = e.exercise_id
      WHERE e.deleted = 0
      ORDER BY e.position`,
    [program.id],
  );
  const days: TrainDay[] = dayRows.map((d) => ({
    id: d.id,
    name: d.name,
    weekday: d.weekday,
    exercises: exRows
      .filter((e) => e.program_day_id === d.id)
      .map((e) => ({
        exerciseId: e.exercise_id,
        name: e.name ?? e.exercise_id,
        sets: e.target_sets,
        repMin: e.rep_min,
        repMax: e.rep_max,
        primary: e.primary_muscles ? JSON.parse(e.primary_muscles) : [],
        secondary: e.secondary_muscles ? JSON.parse(e.secondary_muscles) : [],
      })),
  }));

  const overrides = await loadOverrides(db, weekStart, weekEnd);

  const sessions = await db.all<{ id: string; date: string; started_at: number; ended_at: number | null }>(
    "SELECT id, date, started_at, ended_at FROM sessions WHERE deleted = 0 AND status = 'done' AND date BETWEEN ? AND ?",
    [weekStart, weekEnd],
  );
  const volume = await db.all<{ session_id: string; kg: number }>(
    `SELECT s.session_id, SUM(s.weight_kg * s.reps) AS kg
       FROM sets s JOIN sessions x ON x.id = s.session_id AND x.deleted = 0 AND x.status = 'done' AND x.date BETWEEN ? AND ?
      WHERE s.deleted = 0 AND s.done_at IS NOT NULL AND s.is_warmup = 0
      GROUP BY s.session_id`,
    [weekStart, weekEnd],
  );
  const done: WeekData['done'] = {};
  for (const s of sessions) {
    const kg = volume.find((v) => v.session_id === s.id)?.kg ?? 0;
    const minutes = s.ended_at ? Math.round((s.ended_at - s.started_at) / 60_000) : 0;
    const prev = done[s.date];
    done[s.date] = { sessionId: s.id, minutes: (prev?.minutes ?? 0) + minutes, volumeKg: (prev?.volumeKg ?? 0) + kg };
  }
  return { programName: program.name, weekStart, days, overrides, done };
}

async function loadOverrides(db: Db, from: string, to: string): Promise<OverrideRow[]> {
  const rows = await db.all<{ id: string; date: string; program_day_id: string | null; is_rest: number; short: number }>(
    'SELECT id, date, program_day_id, is_rest, short FROM schedule_overrides WHERE deleted = 0 AND date BETWEEN ? AND ? ORDER BY date',
    [from, to],
  );
  return rows.map((r) => ({ id: r.id, date: r.date, dayId: r.program_day_id, isRest: r.is_rest === 1, short: r.short === 1 }));
}

/**
 * Saves changed days of the weekly plan as the smallest set of override writes, in one transaction.
 * The same call undoes a change: pass the days as they were before.
 */
export async function commitSlots(db: Db, store: Store, changed: Slot[]): Promise<void> {
  if (changed.length === 0) return;
  const dates = changed.map((c) => c.date).sort();
  const [program] = await db.all<{ id: string }>('SELECT id FROM programs WHERE deleted = 0 AND active = 1 ORDER BY id LIMIT 1');
  if (!program) throw new Error('no active program');
  const plan = await db.all<{ id: string; weekday: number | null }>('SELECT id, weekday FROM program_days WHERE program_id = ? AND deleted = 0 ORDER BY position', [program.id]);
  const existing = await loadOverrides(db, dates[0]!, dates[dates.length - 1]!);
  const ops = overrideOps(changed, plan, existing);
  await store.batch(async (tx) => {
    for (const op of ops) {
      if (op.kind === 'remove') await tx.remove('schedule_overrides', op.id);
      else {
        const values = { program_day_id: op.slot.dayId, is_rest: op.slot.dayId === null ? 1 : 0, short: op.slot.short ? 1 : 0 };
        if (op.kind === 'update') await tx.update('schedule_overrides', op.id, values);
        else await tx.insert('schedule_overrides', { date: op.slot.date, ...values });
      }
    }
  });
}
