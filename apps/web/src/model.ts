import type { SyncRecord } from '@fitness/api';
import { localDate, plansByWeek, type OverrideRow, type PlanDay } from '@fitness/stats';

// The dashboard's view of one person's data: the synced rows, with deleted rows and orphans dropped.
// Nothing is calculated here (streaks, records and totals come from @fitness/stats in derive.ts).

export interface ProgramDay {
  id: string;
  name: string;
  weekday: number | null;
}
export interface Program {
  id: string;
  name: string;
  startedOn: string;
  days: ProgramDay[];
}
export interface Session {
  id: string;
  date: string;
  name: string;
  startedAt: number;
  endedAt: number | null;
  status: string;
}
export interface SetRow {
  id: string;
  sessionId: string;
  exerciseId: string;
  position: number;
  setIndex: number;
  weightKg: number;
  reps: number;
  isWarmup: boolean;
  done: boolean;
}
export interface MealItem {
  name: string;
  amount: number;
  unit: string;
  grams: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}
export interface Meal {
  id: string;
  date: string;
  eatenAt: number;
  slot: string | null;
  items: MealItem[];
}
export interface WeighIn {
  measuredAt: number;
  date: string;
  weightKg: number;
}
export interface Model {
  /** The rows as pulled, for the program editor, which writes rows back. */
  records: SyncRecord[];
  /** How weights are shown. Stored weights are always kg. */
  units: 'metric' | 'imperial';
  program: Program | null;
  overrides: OverrideRow[];
  /** The plan of each past week, from the program trained that week (plansByWeek). */
  pastPlans: Record<string, PlanDay[]>;
  sessions: Session[];
  sets: SetRow[];
  meals: Meal[];
  weighIns: WeighIn[];
}

type Data = Record<string, unknown>;
const str = (v: unknown, d = '') => (typeof v === 'string' ? v : d);
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

export function buildModel(records: SyncRecord[]): Model {
  const live = (table: SyncRecord['table']) => records.filter((r) => r.table === table && !r.deleted);

  // Active program: the oldest one if there are several, the same choice the phone makes (UUIDv7 ids sort by creation).
  const prog = live('programs')
    .filter((r) => num((r.data as Data).active, 1) === 1)
    .sort((a, b) => (a.id < b.id ? -1 : 1))[0];
  const program: Program | null = prog
    ? {
        id: prog.id,
        name: str(prog.data.name),
        startedOn: str(prog.data.started_on),
        days: live('program_days')
          .filter((r) => r.data.program_id === prog.id)
          .sort((a, b) => num(a.data.position) - num(b.data.position))
          .map((r) => ({ id: r.id, name: str(r.data.name), weekday: r.data.weekday === null || r.data.weekday === undefined ? null : num(r.data.weekday) })),
      }
    : null;

  // One override per date: the newest wins if two phones each changed the same date.
  const byDate = new Map<string, SyncRecord>();
  for (const r of live('schedule_overrides')) {
    const date = str(r.data.date);
    const cur = byDate.get(date);
    if (!cur || r.updated_at > cur.updated_at) byDate.set(date, r);
  }
  const overrides: OverrideRow[] = [...byDate.values()].map((r) => ({
    id: r.id,
    date: str(r.data.date),
    dayId: typeof r.data.program_day_id === 'string' ? r.data.program_day_id : null,
    isRest: num(r.data.is_rest) === 1,
    short: num(r.data.short) === 1,
  }));

  const sessions: Session[] = live('sessions')
    .map((r) => ({ id: r.id, date: str(r.data.date), name: str(r.data.name), startedAt: num(r.data.started_at), endedAt: r.data.ended_at === null || r.data.ended_at === undefined ? null : num(r.data.ended_at), status: str(r.data.status) }))
    .sort((a, b) => a.startedAt - b.startedAt);
  const dayProgram: Record<string, string> = {};
  const plans: Record<string, PlanDay[]> = {};
  for (const r of live('program_days')) {
    const programId = str(r.data.program_id);
    dayProgram[r.id] = programId;
    (plans[programId] ??= []).push({ id: r.id, weekday: typeof r.data.weekday === 'number' ? r.data.weekday : null });
  }
  const pastPlans = plansByWeek(live('sessions').filter((r) => r.data.status === 'done').map((r) => ({ date: str(r.data.date), dayId: str(r.data.program_day_id) || null })), dayProgram, plans);
  const sessionIds = new Set(sessions.map((s) => s.id));

  const sets: SetRow[] = live('sets')
    .filter((r) => sessionIds.has(str(r.data.session_id)))
    .map((r) => ({
      id: r.id,
      sessionId: str(r.data.session_id),
      exerciseId: str(r.data.exercise_id),
      position: num(r.data.position),
      setIndex: num(r.data.set_index),
      weightKg: num(r.data.weight_kg),
      reps: num(r.data.reps),
      isWarmup: num(r.data.is_warmup) === 1,
      done: r.data.done_at !== null && r.data.done_at !== undefined,
    }))
    .sort((a, b) => a.position - b.position || a.setIndex - b.setIndex);

  const mealRows = live('meals');
  const mealIds = new Set(mealRows.map((r) => r.id));
  const items = new Map<string, (MealItem & { position: number })[]>();
  for (const r of live('meal_items')) {
    const mealId = str(r.data.meal_id);
    if (!mealIds.has(mealId)) continue;
    const list = items.get(mealId) ?? [];
    list.push({
      position: num(r.data.position),
      name: str(r.data.name),
      amount: num(r.data.amount),
      unit: str(r.data.unit),
      grams: num(r.data.grams),
      kcal: num(r.data.kcal),
      protein: num(r.data.protein_g),
      carbs: num(r.data.carbs_g),
      fat: num(r.data.fat_g),
    });
    items.set(mealId, list);
  }
  const meals: Meal[] = mealRows
    .map((r) => ({
      id: r.id,
      date: str(r.data.date),
      eatenAt: num(r.data.eaten_at),
      slot: typeof r.data.slot === 'string' ? r.data.slot : null,
      items: (items.get(r.id) ?? []).sort((a, b) => a.position - b.position).map(({ position: _p, ...item }) => item),
    }))
    .sort((a, b) => a.eatenAt - b.eatenAt);

  const weighIns: WeighIn[] = live('weigh_ins')
    .map((r) => ({ measuredAt: num(r.data.measured_at), date: localDate(new Date(num(r.data.measured_at))), weightKg: num(r.data.weight_kg) }))
    .sort((a, b) => a.measuredAt - b.measuredAt);

  const profile = live('profile').sort((a, b) => b.updated_at - a.updated_at)[0];
  const units = profile?.data.units === 'imperial' ? 'imperial' : 'metric';

  return { records, units, program, overrides, pastPlans, sessions, sets, meals, weighIns };
}
