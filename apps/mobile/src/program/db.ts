// Your programs: the list, the editor's draft, and switching between them. A program is ordinary synced rows
// (programs, program_days, program_day_exercises), so one made on any phone reaches the others through the server.
import { buildProgram, moves, templates, type Equipment } from '@fitness/data';
import { DOW } from '../train/format';
import type { Store, Tx } from '../db/store';
import type { Db } from '../db/types';

export interface DraftExercise {
  /** Row id once saved. */
  id?: string;
  exerciseId: string;
  name: string;
  primary: string[];
  secondary: string[];
  sets: number;
  repMin: number;
  repMax: number;
  stepKg: number;
}
export interface DraftDay {
  id?: string;
  name: string;
  /** 0 = Monday. Each day of a program has its own weekday. */
  weekday: number;
  exercises: DraftExercise[];
}
export interface ProgramDraft {
  id?: string;
  templateId: string | null;
  name: string;
  days: DraftDay[];
}

export interface ProgramSummary {
  id: string;
  name: string;
  current: boolean;
  days: { name: string; weekday: number | null }[];
  exercises: number;
  /** Finished workouts done on this program. */
  workouts: number;
}

export const LIMITS = { name: 40, exercises: 15, sets: 10, reps: 50 } as const;

const list = (json: string | null): string[] => (json ? (JSON.parse(json) as string[]) : []);

async function currentId(db: Db): Promise<string | null> {
  const [p] = await db.all<{ id: string }>('SELECT id FROM programs WHERE deleted = 0 AND active = 1 ORDER BY id LIMIT 1');
  return p?.id ?? null;
}

/** Every program, the current one first, then the newest. */
export async function listPrograms(db: Db): Promise<ProgramSummary[]> {
  const cur = await currentId(db);
  const programs = await db.all<{ id: string; name: string }>('SELECT id, name FROM programs WHERE deleted = 0 ORDER BY id DESC');
  const days = await db.all<{ program_id: string; name: string; weekday: number | null; exercises: number; workouts: number }>(
    `SELECT d.program_id, d.name, d.weekday,
            (SELECT COUNT(*) FROM program_day_exercises e WHERE e.program_day_id = d.id AND e.deleted = 0) AS exercises,
            (SELECT COUNT(*) FROM sessions s WHERE s.program_day_id = d.id AND s.deleted = 0 AND s.status = 'done') AS workouts
       FROM program_days d WHERE d.deleted = 0 ORDER BY d.position`,
  );
  return programs
    .map((p) => {
      const mine = days.filter((d) => d.program_id === p.id);
      return { ...p, current: p.id === cur, days: mine.map((d) => ({ name: d.name, weekday: d.weekday })), exercises: mine.reduce((n, d) => n + d.exercises, 0), workouts: mine.reduce((n, d) => n + d.workouts, 0) };
    })
    .sort((a, b) => Number(b.current) - Number(a.current));
}

/** A saved program, ready to edit. A day with no weekday (none are made that way today) takes the first free one. */
export async function loadDraft(db: Db, id: string): Promise<ProgramDraft> {
  const [p] = await db.all<{ name: string; template_id: string | null }>('SELECT name, template_id FROM programs WHERE id = ? AND deleted = 0', [id]);
  if (!p) throw new Error('That program is no longer here.');
  const dayRows = await db.all<{ id: string; name: string; weekday: number | null }>('SELECT id, name, weekday FROM program_days WHERE program_id = ? AND deleted = 0 ORDER BY position', [id]);
  const taken = new Set<number>();
  const days: DraftDay[] = [];
  for (const d of dayRows) {
    const free = [0, 1, 2, 3, 4, 5, 6].find((w) => !taken.has(w));
    const weekday = d.weekday !== null && !taken.has(d.weekday) ? d.weekday : free;
    if (weekday === undefined) break;
    taken.add(weekday);
    const ex = await db.all<{ id: string; exercise_id: string; name: string | null; target_sets: number; rep_min: number; rep_max: number; step_kg: number; primary_muscles: string | null; secondary_muscles: string | null }>(
      `SELECT e.id, e.exercise_id, x.name, e.target_sets, e.rep_min, e.rep_max, e.step_kg, x.primary_muscles, x.secondary_muscles
         FROM program_day_exercises e LEFT JOIN exercises x ON x.id = e.exercise_id WHERE e.program_day_id = ? AND e.deleted = 0 ORDER BY e.position`,
      [d.id],
    );
    days.push({
      id: d.id,
      name: d.name,
      weekday,
      exercises: ex.map((e) => ({ id: e.id, exerciseId: e.exercise_id, name: e.name ?? e.exercise_id, primary: list(e.primary_muscles), secondary: list(e.secondary_muscles), sets: e.target_sets, repMin: e.rep_min, repMax: e.rep_max, stepKg: e.step_kg })),
    });
  }
  return { id, templateId: p.template_id, name: p.name, days: days.sort((a, b) => a.weekday - b.weekday) };
}

/** An unsaved copy of a built-in program, fitted to the equipment and session length chosen at setup. */
export async function draftFromTemplate(db: Db, templateId: string): Promise<ProgramDraft> {
  const t = templates.find((x) => x.id === templateId);
  if (!t) throw new Error(`unknown template ${templateId}`);
  const [p] = await db.all<{ equipment: Equipment | null; minutes: number | null }>('SELECT equipment, minutes_per_session AS minutes FROM profile WHERE deleted = 0 AND onboarded_at IS NOT NULL LIMIT 1');
  const built = buildProgram(t, p?.equipment ?? 'gym', p?.minutes ?? 60, moves);
  const info = new Map((await db.all<{ id: string; name: string; primary_muscles: string; secondary_muscles: string }>('SELECT id, name, primary_muscles, secondary_muscles FROM exercises')).map((e) => [e.id, e]));
  return {
    templateId: t.id,
    name: t.name.slice(0, LIMITS.name),
    days: built.map((d, i) => ({
      name: d.name,
      weekday: t.weekdays[i]!,
      exercises: d.exercises.map((e) => {
        const x = info.get(e.exerciseId);
        return { ...e, name: x?.name ?? e.exerciseId, primary: list(x?.primary_muscles ?? null), secondary: list(x?.secondary_muscles ?? null) };
      }),
    })),
  };
}

/** What stops this draft being saved, in words for the person, or null when it is fine. */
export function draftProblem(d: ProgramDraft): string | null {
  const whole = (n: number, lo: number, hi: number) => Number.isInteger(n) && n >= lo && n <= hi;
  if (!d.name.trim()) return 'Give your program a name.';
  if (d.name.trim().length > LIMITS.name) return `Keep the name to ${LIMITS.name} letters.`;
  if (d.days.length === 0) return 'Pick at least one training day.';
  if (d.days.some((x) => !whole(x.weekday, 0, 6)) || new Set(d.days.map((x) => x.weekday)).size !== d.days.length) return 'Each training day needs its own weekday.';
  for (const day of d.days) {
    const where = DOW[day.weekday]!;
    if (!day.name.trim()) return `Give ${where} a name.`;
    if (day.name.trim().length > LIMITS.name) return `Keep the name of ${where} to ${LIMITS.name} letters.`;
    if (day.exercises.length === 0) return `Add an exercise to ${day.name.trim()} (${where}).`;
    if (day.exercises.length > LIMITS.exercises) return `${day.name.trim()} has more than ${LIMITS.exercises} exercises.`;
    if (new Set(day.exercises.map((e) => e.exerciseId)).size !== day.exercises.length) return `${day.name.trim()} has the same exercise twice.`;
    for (const e of day.exercises) {
      if (!whole(e.sets, 1, LIMITS.sets)) return `${e.name}: use 1 to ${LIMITS.sets} sets.`;
      if (!whole(e.repMin, 1, LIMITS.reps) || !whole(e.repMax, 1, LIMITS.reps) || e.repMin > e.repMax) return `${e.name}: check the reps.`;
      if (!Number.isFinite(e.stepKg) || e.stepKg <= 0 || e.stepKg > 50) return `${e.name}: check the weight step.`;
    }
  }
  return null;
}

/** Moved days are tied to the plan they were made on, so a new plan starts clean from today. Earlier ones are history. */
async function clearComingSwaps(db: Db, tx: Tx, today: string) {
  for (const o of await db.all<{ id: string }>('SELECT id FROM schedule_overrides WHERE deleted = 0 AND date >= ?', [today])) await tx.remove('schedule_overrides', o.id);
}

/** Saves a new program (not yet in use), or the changes to an existing one. Only rows that changed are written. Returns its id. */
export async function saveProgram(db: Db, store: Store, draft: ProgramDraft, today: string): Promise<string> {
  const problem = draftProblem(draft);
  if (problem) throw new Error(problem);
  const days = [...draft.days].sort((a, b) => a.weekday - b.weekday);
  const name = draft.name.trim();

  return store.batch(async (tx) => {
    let programId = draft.id;
    if (programId === undefined) {
      const version = templates.find((t) => t.id === draft.templateId)?.version ?? null;
      programId = await tx.insert('programs', { template_id: draft.templateId, template_version: version, name, started_on: today, active: 0 });
    } else {
      const [p] = await db.all<{ name: string }>('SELECT name FROM programs WHERE id = ? AND deleted = 0', [programId]);
      if (!p) throw new Error('That program is no longer here.');
      if (p.name !== name) await tx.update('programs', programId, { name });
    }

    const oldDays = await db.all<{ id: string; name: string; weekday: number | null; position: number }>('SELECT id, name, weekday, position FROM program_days WHERE program_id = ? AND deleted = 0', [programId]);
    let scheduleChanged = days.length !== oldDays.length;
    for (const [position, day] of days.entries()) {
      const values = { name: day.name.trim(), weekday: day.weekday, position };
      const was = oldDays.find((o) => o.id === day.id);
      let dayId = was?.id;
      if (!was || !dayId) {
        dayId = await tx.insert('program_days', { program_id: programId, ...values });
        scheduleChanged = true;
      } else {
        if (was.weekday !== day.weekday) scheduleChanged = true;
        if (was.name !== values.name || was.weekday !== values.weekday || was.position !== position) await tx.update('program_days', dayId, values);
      }

      const oldEx = await db.all<{ id: string; exercise_id: string; position: number; target_sets: number; rep_min: number; rep_max: number; step_kg: number }>(
        'SELECT id, exercise_id, position, target_sets, rep_min, rep_max, step_kg FROM program_day_exercises WHERE program_day_id = ? AND deleted = 0',
        [dayId],
      );
      for (const [i, e] of day.exercises.entries()) {
        const row = { exercise_id: e.exerciseId, position: i, target_sets: e.sets, rep_min: e.repMin, rep_max: e.repMax, step_kg: e.stepKg };
        const prev = oldEx.find((o) => o.id === e.id);
        if (!prev) await tx.insert('program_day_exercises', { program_day_id: dayId, ...row });
        else if ((Object.keys(row) as (keyof typeof row)[]).some((k) => prev[k] !== row[k])) await tx.update('program_day_exercises', prev.id, row);
      }
      for (const o of oldEx) if (!day.exercises.some((e) => e.id === o.id)) await tx.remove('program_day_exercises', o.id);
    }
    for (const o of oldDays) {
      if (days.some((d) => d.id === o.id)) continue;
      for (const e of await db.all<{ id: string }>('SELECT id FROM program_day_exercises WHERE program_day_id = ? AND deleted = 0', [o.id])) await tx.remove('program_day_exercises', e.id);
      await tx.remove('program_days', o.id);
    }
    if (scheduleChanged && programId === (await currentId(db))) await clearComingSwaps(db, tx, today);
    return programId;
  });
}

/**
 * Makes one program the current one and every other inactive. It takes over the start date of the program it replaces,
 * so the streak carries on (past weeks are still judged by the program trained then, see plansByWeek).
 */
export async function switchProgram(db: Db, store: Store, id: string, today: string): Promise<void> {
  const [target] = await db.all<{ started_on: string; active: number }>('SELECT started_on, active FROM programs WHERE id = ? AND deleted = 0', [id]);
  if (!target) throw new Error('That program is no longer here.');
  const cur = await currentId(db);
  const others = await db.all<{ id: string; started_on: string }>('SELECT id, started_on FROM programs WHERE deleted = 0 AND active = 1 AND id <> ?', [id]);
  const startedOn = [today, target.started_on, ...others.map((o) => o.started_on)].sort()[0]!;
  await store.batch(async (tx) => {
    for (const o of others) await tx.update('programs', o.id, { active: 0 });
    if (target.active !== 1 || target.started_on !== startedOn) await tx.update('programs', id, { active: 1, started_on: startedOn });
    if (cur !== id) await clearComingSwaps(db, tx, today);
  });
}

/** Removes a program you are not using. Its days stay as they are, so workouts done on it keep their place in your history. */
export async function removeProgram(db: Db, store: Store, id: string): Promise<void> {
  if (id === (await currentId(db))) throw new Error('This is your current program. Switch to another one first.');
  await store.remove('programs', id);
}
