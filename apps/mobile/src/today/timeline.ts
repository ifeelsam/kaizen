import type { Slot } from '../food/portions';
import { fmtWeight, weightLabel, type Units } from '../units/convert';

export interface DayMeal {
  id: string;
  slot: Slot | null;
  at: number;
  names: string[];
  kcal: number;
}
export interface DayWeighIn {
  id: string;
  at: number;
  kg: number;
}
export interface DaySession {
  id: string;
  at: number;
  endedAt: number | null;
  name: string;
  minutes: number;
  /** Sets done, and personal records set, in the session. */
  sets: number;
  records: number;
}
/** The workout running now, if it started today. What it shows (time, rest, progress) is read live from the session itself. */
export interface ActiveToday {
  id: string;
  at: number;
  name: string;
}
export interface DayActivity {
  id: string;
  at: number;
  title: string;
  minutes: number;
}
export interface PlannedWorkout {
  dayId: string;
  name: string;
  sub: string;
}

export type TimelineItem =
  | { kind: 'weigh-in' | 'meal' | 'activity'; at: number; id: string; title: string; value: string }
  | { kind: 'workout-done'; at: number; id: string; name: string; endedAt: number | null; minutes: number; sets: number; records: number }
  | { kind: 'workout-active'; at: number; id: string; name: string }
  | { kind: 'now'; at: number }
  | ({ kind: 'workout-planned' } & PlannedWorkout)
  | { kind: 'meal-prompt'; slot: Slot };

/** When each meal usually happens, in minutes after midnight. Only used to suggest the next one to log. */
const TYPICAL: [Slot, number][] = [
  ['breakfast', 8 * 60],
  ['lunch', 13 * 60],
  ['snack', 16 * 60 + 30],
  ['dinner', 20 * 60],
];

/**
 * The "Your day" list: what happened, in time order, then a marker for now, today's planned workout, and one prompt
 * for the next usual meal that is not logged yet. Late in the evening there is no prompt, so a missed meal is never pointed out.
 */
export function buildTimeline(a: { now: number; meals: DayMeal[]; weighIns: DayWeighIn[]; sessions: DaySession[]; activities?: DayActivity[]; active?: ActiveToday | null; planned: PlannedWorkout | null; units?: Units }): TimelineItem[] {
  const logged: Extract<TimelineItem, { id: string }>[] = [
    ...a.weighIns.map((w) => ({ kind: 'weigh-in' as const, at: w.at, id: w.id, title: 'Weigh-in', value: `${fmtWeight(w.kg, a.units ?? 'metric')} ${weightLabel(a.units ?? 'metric')}` })),
    ...a.meals.map((m) => ({ kind: 'meal' as const, at: m.at, id: m.id, title: m.names.join(', '), value: String(Math.round(m.kcal)) })),
    ...(a.activities ?? []).map((x) => ({ kind: 'activity' as const, at: x.at, id: x.id, title: x.title, value: `${x.minutes} min` })),
    ...a.sessions.map((s) => ({ kind: 'workout-done' as const, at: s.at, id: s.id, name: s.name, endedAt: s.endedAt, minutes: s.minutes, sets: s.sets, records: s.records })),
    ...(a.active ? [{ kind: 'workout-active' as const, at: a.active.at, id: a.active.id, name: a.active.name }] : []),
  ].sort((x, y) => x.at - y.at);

  const out: TimelineItem[] = [...logged.filter((i) => i.at <= a.now), { kind: 'now', at: a.now }];
  if (a.planned && !a.active) out.push({ kind: 'workout-planned', ...a.planned });
  out.push(...logged.filter((i) => i.at > a.now));

  const d = new Date(a.now);
  const nowMin = d.getHours() * 60 + d.getMinutes();
  const have = new Set(a.meals.map((m) => m.slot));
  const next = TYPICAL.find(([slot, min]) => min > nowMin && !have.has(slot));
  if (next) out.push({ kind: 'meal-prompt', slot: next[0] });
  return out;
}
