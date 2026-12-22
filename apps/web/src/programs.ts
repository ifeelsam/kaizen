import type { SyncRecord } from '@fitness/api';
import { createUuidv7, draftProblem, type DraftDay, type LibraryExercise, type ProgramDraft } from '@fitness/stats';

// Programs as synced rows: read from the pulled records, written back as records to push. The phone receives them like
// a change from another phone. Nothing here talks to the server.

const newId = createUuidv7();
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const byPosition = (a: SyncRecord, b: SyncRecord) => num(a.data.position) - num(b.data.position);
const live = (records: SyncRecord[], table: SyncRecord['table']) => records.filter((r) => r.table === table && !r.deleted);

export interface ProgramSummary {
  id: string;
  name: string;
  current: boolean;
  days: { name: string; weekday: number | null }[];
  exercises: number;
}

/** Every program, the current one (the oldest active, as on the phone) first, then the newest. */
export function programList(records: SyncRecord[]): ProgramSummary[] {
  const programs = live(records, 'programs').sort((a, b) => (a.id < b.id ? 1 : -1));
  const current = programs.filter((p) => num(p.data.active, 1) === 1).at(-1)?.id;
  const days = live(records, 'program_days').sort(byPosition);
  const exercises = live(records, 'program_day_exercises');
  return programs
    .map((p) => {
      const mine = days.filter((d) => d.data.program_id === p.id);
      const ids = new Set(mine.map((d) => d.id));
      return {
        id: p.id,
        name: str(p.data.name),
        current: p.id === current,
        days: mine.map((d) => ({ name: str(d.data.name), weekday: typeof d.data.weekday === 'number' ? d.data.weekday : null })),
        exercises: exercises.filter((e) => ids.has(str(e.data.program_day_id))).length,
      };
    })
    .sort((a, b) => Number(b.current) - Number(a.current));
}

export function draftOf(records: SyncRecord[], id: string, library: LibraryExercise[]): ProgramDraft {
  const p = live(records, 'programs').find((r) => r.id === id);
  if (!p) throw new Error('That program is no longer here.');
  const info = new Map(library.map((e) => [e.id, e]));
  const taken = new Set<number>();
  const days: DraftDay[] = [];
  for (const d of live(records, 'program_days').filter((r) => r.data.program_id === id).sort(byPosition)) {
    const wanted = d.data.weekday;
    const weekday = typeof wanted === 'number' && !taken.has(wanted) ? wanted : [0, 1, 2, 3, 4, 5, 6].find((w) => !taken.has(w));
    if (weekday === undefined) break;
    taken.add(weekday);
    days.push({
      id: d.id,
      name: str(d.data.name),
      weekday,
      exercises: live(records, 'program_day_exercises')
        .filter((e) => e.data.program_day_id === d.id)
        .sort(byPosition)
        .map((e) => {
          const exerciseId = str(e.data.exercise_id);
          const x = info.get(exerciseId);
          return { id: e.id, exerciseId, name: x?.name ?? exerciseId, primary: x?.primary ?? [], secondary: x?.secondary ?? [], sets: num(e.data.target_sets, 3), repMin: num(e.data.rep_min, 8), repMax: num(e.data.rep_max, 12), stepKg: num(e.data.step_kg, 2.5) };
        }),
    });
  }
  return { id, templateId: str(p.data.template_id) || null, name: str(p.data.name), days: days.sort((a, b) => a.weekday - b.weekday) };
}

/** An edit or delete of a row we hold. Always newer than what it replaces, even if this computer's clock is behind. */
const touch = (r: SyncRecord, data: Record<string, unknown>, now: number, deleted = false): SyncRecord => ({ table: r.table, id: r.id, updated_at: Math.max(now, r.updated_at + 1), deleted, data: { ...r.data, ...data } });
const differs = (r: SyncRecord, data: Record<string, unknown>) => Object.entries(data).some(([k, v]) => r.data[k] !== v);

/**
 * The records that save this draft: a new program is saved but not in use (the phone's "Use this" does that); an
 * existing one gets only the rows that changed. The same rules as saveProgram in the app.
 */
export function saveRecords(records: SyncRecord[], draft: ProgramDraft, now: number, today: string): SyncRecord[] {
  const problem = draftProblem(draft);
  if (problem) throw new Error(problem);
  const out: SyncRecord[] = [];
  const add = (table: SyncRecord['table'], data: Record<string, unknown>) => {
    const id = newId(now);
    out.push({ table, id, updated_at: now, deleted: false, data });
    return id;
  };
  const put = (r: SyncRecord, data: Record<string, unknown>) => {
    if (differs(r, data)) out.push(touch(r, data, now));
  };

  const name = draft.name.trim();
  let programId = draft.id;
  if (programId === undefined) {
    programId = add('programs', { template_id: draft.templateId, template_version: null, name, started_on: today, active: 0 });
  } else {
    const p = live(records, 'programs').find((r) => r.id === programId);
    if (!p) throw new Error('That program is no longer here.');
    put(p, { name });
  }

  const days = [...draft.days].sort((a, b) => a.weekday - b.weekday);
  const oldDays = live(records, 'program_days').filter((r) => r.data.program_id === programId);
  const oldExercises = live(records, 'program_day_exercises');
  let scheduleChanged = days.length !== oldDays.length;
  for (const [position, day] of days.entries()) {
    const data = { name: day.name.trim(), weekday: day.weekday, position };
    const was = oldDays.find((r) => r.id === day.id);
    if (!was || was.data.weekday !== day.weekday) scheduleChanged = true;
    if (was) put(was, data);
    const dayId = was?.id ?? add('program_days', { program_id: programId, ...data });
    const before = oldExercises.filter((r) => r.data.program_day_id === dayId);
    for (const [i, e] of day.exercises.entries()) {
      const row = { exercise_id: e.exerciseId, position: i, target_sets: e.sets, rep_min: e.repMin, rep_max: e.repMax, step_kg: e.stepKg };
      const prev = before.find((r) => r.id === e.id);
      if (prev) put(prev, row);
      else add('program_day_exercises', { program_day_id: dayId, rest_s: null, ...row });
    }
    for (const r of before) if (!day.exercises.some((e) => e.id === r.id)) out.push(touch(r, {}, now, true));
  }
  for (const d of oldDays) {
    if (days.some((x) => x.id === d.id)) continue;
    for (const r of oldExercises) if (r.data.program_day_id === d.id) out.push(touch(r, {}, now, true));
    out.push(touch(d, {}, now, true));
  }
  // Moved days belong to the plan they were made on: a changed week starts clean from today.
  if (scheduleChanged && programList(records).some((p) => p.id === programId && p.current)) {
    for (const o of live(records, 'schedule_overrides')) if (str(o.data.date) >= today) out.push(touch(o, {}, now, true));
  }
  return out;
}

/** Removes a program that is not in use. Its days stay, so workouts done on it keep their place in history. */
export function removeRecords(records: SyncRecord[], id: string, now: number): SyncRecord[] {
  if (programList(records).some((p) => p.id === id && p.current)) throw new Error('This is your current program. Switch to another one on your phone first.');
  return live(records, 'programs').filter((r) => r.id === id).map((r) => touch(r, {}, now, true));
}
