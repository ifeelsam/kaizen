import { addDays, newRecords, personalRecords, planOfWeek, resolveWeek, weekStartOf, workoutStreak, type ExerciseRecords, type LoggedSet, type NewRecord, type StreakInput } from '@fitness/stats';
import type { Model, SetRow, WeighIn } from './model';

/** Everything the dashboard shows is worked out here with @fitness/stats from the logs; nothing is stored. */

export const doneDates = (m: Model): string[] => m.sessions.filter((s) => s.status === 'done').map((s) => s.date);

const streakInput = (m: Model, today: string): StreakInput | null =>
  m.program ? { today, programStart: m.program.startedOn, days: m.program.days.map((d) => ({ id: d.id, weekday: d.weekday })), overrides: m.overrides, doneDates: doneDates(m), pastPlans: m.pastPlans } : null;

export function streakOf(m: Model, today: string): { current: number; best: number } {
  const input = streakInput(m, today);
  return input ? workoutStreak(input) : { current: 0, best: 0 };
}

/** The last `weeks` weeks, oldest first, with the sessions planned (after swaps and rest days) and finished in each. */
export function weeklyDone(m: Model, today: string, weeks: number): { weekStart: string; planned: number; done: number }[] {
  const input = streakInput(m, today);
  const done = doneDates(m);
  const thisWeek = weekStartOf(today);
  const out = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const weekStart = addDays(thisWeek, -7 * i);
    const end = addDays(weekStart, 6);
    const planned = input ? resolveWeek(weekStart, planOfWeek(weekStart, input), input.overrides).filter((s) => s.dayId !== null && s.date >= input.programStart).length : 0;
    out.push({ weekStart, planned, done: done.filter((d) => d >= weekStart && d <= end).length });
  }
  return out;
}

const finished = (m: Model) => new Set(m.sessions.filter((s) => s.status === 'done').map((s) => s.id));

const toLogged = (s: SetRow, date: string): LoggedSet => ({ id: s.id, exerciseId: s.exerciseId, date, weightKg: s.weightKg, reps: s.reps, isWarmup: s.isWarmup });

/** Done sets of finished workouts, oldest first. A set that was planned but never done, or belongs to a running workout, is not history. */
function history(m: Model, onlySessions?: Set<string>): LoggedSet[] {
  const ok = finished(m);
  const date = new Map(m.sessions.map((s) => [s.id, s.date]));
  return m.sets.filter((s) => s.done && ok.has(s.sessionId) && (!onlySessions || onlySessions.has(s.sessionId))).map((s) => toLogged(s, date.get(s.sessionId)!));
}

export const personalBests = (m: Model): Map<string, ExerciseRecords> => personalRecords(history(m));

export interface DaySession {
  id: string;
  name: string;
  durationMin: number | null;
  exercises: { exerciseId: string; sets: { weightKg: number; reps: number; isWarmup: boolean }[] }[];
  setsDone: number;
  volumeKg: number;
  records: NewRecord[];
}
export interface Day {
  date: string;
  sessions: DaySession[];
  meals: { count: number; kcal: number; protein: number; carbs: number; fat: number; items: { slot: string | null; name: string; kcal: number }[] };
  weighIn: WeighIn | null;
}

export function derivedDay(m: Model, date: string): Day {
  const sessions = m.sessions.filter((s) => s.date === date && s.status === 'done');
  const out: DaySession[] = sessions.map((s) => {
    const mine = m.sets.filter((x) => x.sessionId === s.id && x.done);
    const order: string[] = [];
    for (const x of mine) if (!order.includes(x.exerciseId)) order.push(x.exerciseId);
    // The records this workout set, against every finished workout that started before it, as the sets are now.
    const before = new Set(m.sessions.filter((o) => o.status === 'done' && o.id !== s.id && o.startedAt < s.startedAt).map((o) => o.id));
    const mineLogged = mine.filter((x) => !x.isWarmup).map((x) => toLogged(x, s.date));
    return {
      id: s.id,
      name: s.name,
      durationMin: s.endedAt === null ? null : Math.round((s.endedAt - s.startedAt) / 60_000),
      exercises: order.map((exerciseId) => ({ exerciseId, sets: mine.filter((x) => x.exerciseId === exerciseId).map((x) => ({ weightKg: x.weightKg, reps: x.reps, isWarmup: x.isWarmup })) })),
      setsDone: mine.length,
      volumeKg: mineLogged.reduce((sum, x) => sum + x.weightKg * x.reps, 0),
      records: newRecords(history(m, before), mineLogged),
    };
  });
  const meals = m.meals.filter((x) => x.date === date);
  const all = meals.flatMap((x) => x.items.map((i) => ({ ...i, slot: x.slot })));
  return {
    date,
    sessions: out,
    meals: {
      count: meals.length,
      kcal: all.reduce((a, i) => a + i.kcal, 0),
      protein: all.reduce((a, i) => a + i.protein, 0),
      carbs: all.reduce((a, i) => a + i.carbs, 0),
      fat: all.reduce((a, i) => a + i.fat, 0),
      items: all.map((i) => ({ slot: i.slot, name: i.name, kcal: i.kcal })),
    },
    weighIn: m.weighIns.filter((w) => w.date === date).at(-1) ?? null,
  };
}

/** For a month calendar: which days have a finished workout and which have a meal. */
export function monthMarks(m: Model, monthStart: string): Map<string, { workout: boolean; meals: boolean }> {
  const prefix = monthStart.slice(0, 7);
  const marks = new Map<string, { workout: boolean; meals: boolean }>();
  const mark = (date: string, key: 'workout' | 'meals') => {
    if (!date.startsWith(prefix)) return;
    const cur = marks.get(date) ?? { workout: false, meals: false };
    cur[key] = true;
    marks.set(date, cur);
  };
  for (const s of m.sessions) if (s.status === 'done') mark(s.date, 'workout');
  for (const x of m.meals) mark(x.date, 'meals');
  return marks;
}
