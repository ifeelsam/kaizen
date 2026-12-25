import { trimExercises } from '@fitness/data';
import { newRecords, suggestNext, type LoggedSet, type NewRecord, type SetResult, type Suggestion } from '@fitness/stats';
import type { Store } from '../db/store';
import type { Db } from '../db/types';

export interface SessionSet {
  id: string;
  setIndex: number;
  weightKg: number;
  reps: number;
  done: boolean;
}

export interface SessionExercise {
  exerciseId: string;
  name: string;
  position: number;
  repMin: number;
  repMax: number;
  stepKg: number;
  /** What the progression rule suggested from last time. */
  suggestion: Suggestion;
  /** Last time's working sets, or null the first time. */
  last: SetResult[] | null;
  sets: SessionSet[];
}

export interface SessionData {
  id: string;
  date: string;
  name: string;
  programDayId: string | null;
  startedAt: number;
  endedAt: number | null;
  status: string;
  exercises: SessionExercise[];
}

const DEFAULT_RANGE = { repMin: 8, repMax: 12, stepKg: 2.5 };
const SHORT_MINUTES = 30;

const marks = (n: number) => Array(n).fill('?').join(', ');

/** For each exercise, the working sets of the most recent finished session that has it. Exercises never done are absent. */
export async function loadLastSets(db: Db, exerciseIds: string[]): Promise<Record<string, SetResult[]>> {
  if (exerciseIds.length === 0) return {};
  const rows = await db.all<{ exercise_id: string; session_id: string; weight_kg: number; reps: number }>(
    `SELECT s.exercise_id, s.session_id, s.weight_kg, s.reps
       FROM sets s JOIN sessions x ON x.id = s.session_id
      WHERE s.deleted = 0 AND x.deleted = 0 AND x.status = 'done' AND s.done_at IS NOT NULL AND s.is_warmup = 0
        AND s.exercise_id IN (${marks(exerciseIds.length)})
      ORDER BY x.started_at DESC, s.session_id, s.set_index`,
    exerciseIds,
  );
  const out: Record<string, SetResult[]> = {};
  const session: Record<string, string> = {};
  for (const r of rows) {
    session[r.exercise_id] ??= r.session_id;
    if (session[r.exercise_id] === r.session_id) (out[r.exercise_id] ??= []).push({ weightKg: r.weight_kg, reps: r.reps });
  }
  return out;
}

export async function activeSession(db: Db): Promise<{ id: string; date: string; name: string; programDayId: string | null } | null> {
  const [s] = await db.all<{ id: string; date: string; name: string; program_day_id: string | null }>(
    "SELECT id, date, name, program_day_id FROM sessions WHERE deleted = 0 AND status = 'active' ORDER BY started_at DESC LIMIT 1",
  );
  return s ? { id: s.id, date: s.date, name: s.name, programDayId: s.program_day_id } : null;
}

/** Thrown when a workout is already running and a different one is being started. Say what to do with it, then start again with `replace`. */
export class WorkoutRunningError extends Error {
  constructor(readonly running: { id: string; name: string }) {
    super(`${running.name} is already running`);
  }
}

/**
 * Starts a session: one planned set per target set, prefilled from last time. Only one runs at a time. Starting the same
 * day again just resumes it; starting any other asks first (WorkoutRunningError), and `replace` says to finish or discard the old one.
 */
export async function startWorkout(db: Db, store: Store, { dayId, date, short, now, replace }: { dayId: string; date: string; short: boolean; now: number; replace?: 'finish' | 'discard' }): Promise<string> {
  const [day] = await db.all<{ id: string; name: string }>('SELECT id, name FROM program_days WHERE id = ? AND deleted = 0', [dayId]);
  if (!day) throw new Error(`program day ${dayId} not found`);

  const running = await activeSession(db);
  if (running) {
    if (running.date === date && running.programDayId === dayId) return running.id;
    if (!replace) throw new WorkoutRunningError({ id: running.id, name: running.name });
    if (replace === 'finish') await finishWorkout(db, store, running.id, now);
    else await discardWorkout(db, store, running.id);
  }

  const rows = await db.all<{ exercise_id: string; target_sets: number; rep_min: number; rep_max: number; step_kg: number }>(
    'SELECT exercise_id, target_sets, rep_min, rep_max, step_kg FROM program_day_exercises WHERE program_day_id = ? AND deleted = 0 ORDER BY position',
    [dayId],
  );
  const planned = rows.map((r) => ({ exerciseId: r.exercise_id, sets: r.target_sets, repMin: r.rep_min, repMax: r.rep_max, stepKg: r.step_kg }));
  const chosen = short ? trimExercises(planned, SHORT_MINUTES) : planned;
  const last = await loadLastSets(db, chosen.map((e) => e.exerciseId));

  return store.batch(async (tx) => {
    const sessionId = await tx.insert('sessions', { date, program_day_id: dayId, name: day.name, started_at: now, status: 'active' });
    for (const [position, e] of chosen.entries()) {
      const s = suggestNext(last[e.exerciseId] ?? null, e, e.stepKg);
      for (let i = 0; i < e.sets; i++) {
        await tx.insert('sets', { session_id: sessionId, exercise_id: e.exerciseId, position, set_index: i, weight_kg: s.weightKg, reps: s.reps });
      }
    }
    return sessionId;
  });
}

export async function loadSession(db: Db, sessionId: string): Promise<SessionData> {
  const [s] = await db.all<{ id: string; date: string; name: string; program_day_id: string | null; started_at: number; ended_at: number | null; status: string }>(
    'SELECT id, date, name, program_day_id, started_at, ended_at, status FROM sessions WHERE id = ? AND deleted = 0',
    [sessionId],
  );
  if (!s) throw new Error(`session ${sessionId} not found`);
  const sets = await db.all<{ id: string; exercise_id: string; position: number; set_index: number; weight_kg: number; reps: number; done_at: number | null }>(
    'SELECT id, exercise_id, position, set_index, weight_kg, reps, done_at FROM sets WHERE session_id = ? AND deleted = 0 ORDER BY position, set_index',
    [sessionId],
  );
  const ids = [...new Set(sets.map((x) => x.exercise_id))];
  const names = ids.length ? await db.all<{ id: string; name: string }>(`SELECT id, name FROM exercises WHERE id IN (${marks(ids.length)})`, ids) : [];
  const targets = s.program_day_id
    ? await db.all<{ exercise_id: string; rep_min: number; rep_max: number; step_kg: number }>('SELECT exercise_id, rep_min, rep_max, step_kg FROM program_day_exercises WHERE program_day_id = ? AND deleted = 0', [s.program_day_id])
    : [];
  const last = await loadLastSets(db, ids);

  const exercises: SessionExercise[] = [];
  for (const x of sets) {
    let e = exercises.find((y) => y.position === x.position);
    if (!e) {
      const t = targets.find((r) => r.exercise_id === x.exercise_id);
      const range = t ? { repMin: t.rep_min, repMax: t.rep_max, stepKg: t.step_kg } : DEFAULT_RANGE;
      e = {
        exerciseId: x.exercise_id,
        name: names.find((n) => n.id === x.exercise_id)?.name ?? x.exercise_id,
        position: x.position,
        ...range,
        suggestion: suggestNext(last[x.exercise_id] ?? null, range, range.stepKg),
        last: last[x.exercise_id] ?? null,
        sets: [],
      };
      exercises.push(e);
    }
    e.sets.push({ id: x.id, setIndex: x.set_index, weightKg: x.weight_kg, reps: x.reps, done: x.done_at !== null });
  }
  return { id: s.id, date: s.date, name: s.name, programDayId: s.program_day_id, startedAt: s.started_at, endedAt: s.ended_at, status: s.status, exercises };
}

/** Records a set as done. Calling it again corrects the numbers. */
export async function logSet(store: Store, setId: string, { weightKg, reps }: { weightKg: number; reps: number }, now: number = Date.now()): Promise<void> {
  if (!Number.isFinite(weightKg) || weightKg < 0 || weightKg > 1000) throw new Error('weight must be 0 to 1000 kg');
  if (!Number.isInteger(reps) || reps < 0 || reps > 1000) throw new Error('reps must be a whole number from 0 to 1000');
  await store.update('sets', setId, { weight_kg: weightKg, reps, done_at: now });
}

export async function finishWorkout(db: Db, store: Store, sessionId: string, now: number = Date.now()): Promise<void> {
  const [s] = await db.all<{ status: string; started_at: number; ended_at: number | null }>('SELECT status, started_at, ended_at FROM sessions WHERE id = ? AND deleted = 0', [sessionId]);
  if (!s) throw new Error(`session ${sessionId} not found`);
  if (s.status === 'done') return;
  // A reopened workout keeps the end time it first had: the time it sat closed is not training time.
  await store.update('sessions', sessionId, { status: 'done', ended_at: s.ended_at ?? Math.max(now, s.started_at) });
}

/** Throws the workout away (soft delete) so it never counts as history. */
export async function discardWorkout(db: Db, store: Store, sessionId: string): Promise<void> {
  const sets = await db.all<{ id: string }>('SELECT id FROM sets WHERE session_id = ? AND deleted = 0', [sessionId]);
  await store.batch(async (tx) => {
    for (const s of sets) await tx.remove('sets', s.id);
    await tx.remove('sessions', sessionId);
  });
}

export interface Rest {
  /** When the rest ends, ms since epoch. The timer is this timestamp, so it stays right while the app is closed. */
  endAt: number;
  totalMs: number;
}

export async function getRest(db: Db): Promise<Rest | null> {
  const [r] = await db.all<{ value: string }>("SELECT value FROM local_state WHERE key = 'rest'");
  return r ? (JSON.parse(r.value) as Rest) : null;
}

export async function setRest(db: Db, rest: Rest | null): Promise<void> {
  if (rest === null) await db.run("DELETE FROM local_state WHERE key = 'rest'");
  else await db.run("INSERT INTO local_state (key, value) VALUES ('rest', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", [JSON.stringify(rest)]);
}

/**
 * The set being worked on and the numbers in its steppers, before it is logged. Kept in the database so the live screen, the
 * island and the notification are always on the same set with the same numbers. `at` says which change is the newest.
 */
export interface Draft {
  setId: string;
  weightKg: number;
  reps: number;
  at: number;
}

async function readState<T>(db: Db, key: string): Promise<T | null> {
  const [r] = await db.all<{ value: string }>('SELECT value FROM local_state WHERE key = ?', [key]);
  return r ? (JSON.parse(r.value) as T) : null;
}
const writeState = (db: Db, key: string, value: unknown) =>
  db.run('INSERT INTO local_state (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [key, JSON.stringify(value)]);

export const getDraft = (db: Db) => readState<Draft>(db, 'draft');
export const setDraft = (db: Db, draft: Draft) => writeState(db, 'draft', draft);

/** The rest length for this workout, when it was changed from the default on the live screen. */
export async function getRestLength(db: Db, sessionId: string): Promise<number | null> {
  const r = await readState<{ sessionId: string; ms: number }>(db, 'rest_length');
  return r?.sessionId === sessionId ? r.ms : null;
}
export const setRestLength = (db: Db, sessionId: string, ms: number) => writeState(db, 'rest_length', { sessionId, ms });

export interface PreviewExercise {
  exerciseId: string;
  name: string;
  sets: number;
  repMin: number;
  repMax: number;
  stepKg: number;
  primary: string[];
  secondary: string[];
  last: SetResult[] | null;
  suggestion: Suggestion;
}

/** What a program day holds, with last time's numbers and the suggestion for each exercise. Trimmed to 30 minutes if `short`. */
export async function loadDayPreview(db: Db, dayId: string, short: boolean): Promise<{ name: string; exercises: PreviewExercise[] }> {
  const [day] = await db.all<{ name: string }>('SELECT name FROM program_days WHERE id = ? AND deleted = 0', [dayId]);
  if (!day) throw new Error(`program day ${dayId} not found`);
  const rows = await db.all<{ exercise_id: string; name: string | null; target_sets: number; rep_min: number; rep_max: number; step_kg: number; primary_muscles: string | null; secondary_muscles: string | null }>(
    `SELECT e.exercise_id, x.name, e.target_sets, e.rep_min, e.rep_max, e.step_kg, x.primary_muscles, x.secondary_muscles
       FROM program_day_exercises e LEFT JOIN exercises x ON x.id = e.exercise_id
      WHERE e.program_day_id = ? AND e.deleted = 0 ORDER BY e.position`,
    [dayId],
  );
  const all = rows.map((r) => ({
    exerciseId: r.exercise_id,
    name: r.name ?? r.exercise_id,
    sets: r.target_sets,
    repMin: r.rep_min,
    repMax: r.rep_max,
    stepKg: r.step_kg,
    primary: r.primary_muscles ? (JSON.parse(r.primary_muscles) as string[]) : [],
    secondary: r.secondary_muscles ? (JSON.parse(r.secondary_muscles) as string[]) : [],
  }));
  const chosen = short ? trimExercises(all, SHORT_MINUTES) : all;
  const last = await loadLastSets(db, chosen.map((e) => e.exerciseId));
  return { name: day.name, exercises: chosen.map((e) => ({ ...e, last: last[e.exerciseId] ?? null, suggestion: suggestNext(last[e.exerciseId] ?? null, e, e.stepKg) })) };
}

/** Working volume (kg) of the most recent finished session of the same program day before `beforeStartedAt`. Null if none. */
export async function previousVolume(db: Db, programDayId: string | null, beforeStartedAt: number): Promise<number | null> {
  if (!programDayId) return null;
  const [prev] = await db.all<{ id: string }>(
    "SELECT id FROM sessions WHERE deleted = 0 AND status = 'done' AND program_day_id = ? AND started_at < ? ORDER BY started_at DESC LIMIT 1",
    [programDayId, beforeStartedAt],
  );
  if (!prev) return null;
  const [v] = await db.all<{ kg: number | null }>('SELECT SUM(weight_kg * reps) AS kg FROM sets WHERE session_id = ? AND deleted = 0 AND done_at IS NOT NULL AND is_warmup = 0', [prev.id]);
  return v?.kg ?? 0;
}

async function loggedSets(db: Db, where: string, args: (string | number)[]): Promise<LoggedSet[]> {
  const rows = await db.all<{ id: string; exercise_id: string; date: string; weight_kg: number; reps: number }>(
    `SELECT s.id, s.exercise_id, x.date, s.weight_kg, s.reps
       FROM sets s JOIN sessions x ON x.id = s.session_id AND x.deleted = 0
      WHERE s.deleted = 0 AND s.done_at IS NOT NULL AND s.is_warmup = 0 AND ${where}
      ORDER BY x.started_at, s.position, s.set_index`,
    args,
  );
  return rows.map((r) => ({ id: r.id, exerciseId: r.exercise_id, date: r.date, weightKg: r.weight_kg, reps: r.reps, isWarmup: false }));
}

/**
 * The records this session set, against every finished session before it. Always worked out from the sets as they
 * are now, so a deleted or corrected old set changes the answer.
 */
export async function loadSessionRecords(db: Db, sessionId: string): Promise<NewRecord[]> {
  const [s] = await db.all<{ started_at: number }>('SELECT started_at FROM sessions WHERE id = ? AND deleted = 0', [sessionId]);
  if (!s) throw new Error(`session ${sessionId} not found`);
  const history = await loggedSets(db, "x.status = 'done' AND x.id != ? AND x.started_at < ?", [sessionId, s.started_at]);
  const session = await loggedSets(db, 'x.id = ?', [sessionId]);
  return newRecords(history, session);
}


/** Opens a finished workout for editing: it becomes the running workout again, with all its sets and its original end time. */
export async function reopenWorkout(db: Db, store: Store, sessionId: string): Promise<void> {
  const [s] = await db.all<{ status: string }>('SELECT status FROM sessions WHERE id = ? AND deleted = 0', [sessionId]);
  if (!s) throw new Error(`session ${sessionId} not found`);
  if (s.status === 'active') return;
  const running = await activeSession(db);
  if (running) throw new Error('finish the workout that is running first');
  await store.update('sessions', sessionId, { status: 'active' });
}

/** Adds one more set to an exercise, starting from the last set's weight and reps. */
export async function addSet(db: Db, store: Store, sessionId: string, position: number): Promise<string> {
  const rows = await db.all<{ exercise_id: string; set_index: number; weight_kg: number; reps: number }>(
    'SELECT exercise_id, set_index, weight_kg, reps FROM sets WHERE session_id = ? AND position = ? AND deleted = 0 ORDER BY set_index',
    [sessionId, position],
  );
  const last = rows[rows.length - 1];
  if (!last) throw new Error(`no exercise at position ${position} in this workout`);
  return store.insert('sets', { session_id: sessionId, exercise_id: last.exercise_id, position, set_index: last.set_index + 1, weight_kg: last.weight_kg, reps: last.reps });
}

/** Removes a set (a tombstone, never a hard delete). */
export const removeSet = (store: Store, setId: string) => store.remove('sets', setId);

/**
 * Uses a different exercise for one slot of today's workout ("the machine is taken"). Only for this workout: the program
 * is not touched. The sets keep their number and the slot's rep range, and take their weight from your last time with the
 * new exercise. Not allowed once a set of the slot is done (it would be two exercises in one slot), or if the new exercise is
 * already somewhere in the workout.
 */
export async function swapExercise(db: Db, store: Store, sessionId: string, position: number, newExerciseId: string): Promise<void> {
  const session = await loadSession(db, sessionId);
  if (session.status !== 'active') throw new Error('this workout is finished');
  const slot = session.exercises.find((e) => e.position === position);
  if (!slot) throw new Error(`no exercise at position ${position}`);
  if (slot.sets.some((s) => s.done)) throw new Error('you have already logged a set of this exercise, so it cannot be swapped');
  if (slot.exerciseId === newExerciseId) return;
  if (session.exercises.some((e) => e.exerciseId === newExerciseId)) throw new Error('that exercise is already in this workout');
  const [known] = await db.all<{ id: string }>('SELECT id FROM exercises WHERE id = ?', [newExerciseId]);
  if (!known) throw new Error(`exercise ${newExerciseId} not found`);

  // The rep range of the new exercise is whatever the screen will show for it: its program target if the plan has it, else the default.
  const [target] = session.programDayId
    ? await db.all<{ rep_min: number; rep_max: number; step_kg: number }>('SELECT rep_min, rep_max, step_kg FROM program_day_exercises WHERE program_day_id = ? AND exercise_id = ? AND deleted = 0', [session.programDayId, newExerciseId])
    : [];
  const range = target ? { repMin: target.rep_min, repMax: target.rep_max, stepKg: target.step_kg } : DEFAULT_RANGE;
  const last = await loadLastSets(db, [newExerciseId]);
  const next = suggestNext(last[newExerciseId] ?? null, range, range.stepKg);
  await store.batch(async (tx) => {
    for (const s of slot.sets) await tx.update('sets', s.id, { exercise_id: newExerciseId, weight_kg: next.weightKg, reps: next.reps });
  });
}
