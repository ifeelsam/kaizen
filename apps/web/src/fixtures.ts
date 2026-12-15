import type { SyncRecord } from '@fitness/api';

let n = 0;
/** A synced row as the server returns it. */
export function rec(table: SyncRecord['table'], data: Record<string, unknown>, opts: { id?: string; deleted?: boolean; updated_at?: number } = {}): SyncRecord {
  n += 1;
  return { table, id: opts.id ?? `00000000-0000-7000-8000-${String(n).padStart(12, '0')}`, updated_at: opts.updated_at ?? 1_000 + n, deleted: opts.deleted ?? false, data };
}

export const MS = (date: string, hhmm = '10:00') => Date.parse(`${date}T${hhmm}:00Z`);

/** A five-day plan (Mon to Fri) started on 2026-11-30 (a Monday). */
export function plan() {
  const program = rec('programs', { name: 'Split', started_on: '2026-11-30', active: 1 }, { id: 'prog-1' });
  const days = ['Legs', 'Upper', 'Lower', 'Push', 'Pull'].map((name, i) => rec('program_days', { program_id: 'prog-1', position: i, name, weekday: i }, { id: `day-${i}` }));
  return [program, ...days];
}

export function session(date: string, name: string, extra: Record<string, unknown> = {}, id?: string) {
  return rec('sessions', { date, name, started_at: MS(date), ended_at: MS(date, '10:45'), status: 'done', program_day_id: null, ...extra }, { id });
}

export function set(sessionId: string, exerciseId: string, weightKg: number, reps: number, extra: Record<string, unknown> = {}, opts: { deleted?: boolean; id?: string } = {}) {
  return rec('sets', { session_id: sessionId, exercise_id: exerciseId, position: 0, set_index: 0, weight_kg: weightKg, reps, is_warmup: 0, done_at: 1, ...extra }, opts);
}
