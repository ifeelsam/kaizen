import type { Draft, Rest, SessionExercise, SessionSet } from './db';

const hasLeft = (e: SessionExercise) => e.sets.some((s) => !s.done);

/**
 * The exercise being worked on: the one the user chose (even if it is finished, so its sets can be corrected),
 * else the first with sets left. Null when everything is done and nothing is chosen.
 */
export function currentPosition(exercises: SessionExercise[], chosen: number | null): number | null {
  if (chosen !== null && exercises.some((e) => e.position === chosen)) return chosen;
  return exercises.find(hasLeft)?.position ?? null;
}

/** Which set of an exercise is in the steppers: the selected one, else the first not done, else the last (to correct it). */
export function currentSetIndex(sets: { id: string; done: boolean }[], selectedId: string | null): number {
  if (sets.length === 0) return -1;
  const picked = sets.findIndex((s) => s.id === selectedId);
  if (picked >= 0) return picked;
  const next = sets.findIndex((s) => !s.done);
  return next >= 0 ? next : sets.length - 1;
}

/**
 * The numbers a set starts from: what you just lifted, else what you lifted in this set last time, else the plan. Last time only
 * counts at the same weight: when the plan has moved the weight, its reps go with it. A set already logged shows what was logged.
 * The Android notification works this out for itself with the app closed (LiveWorkout.kt): keep the two the same.
 */
export function startFrom(e: SessionExercise, set: SessionSet): { weightKg: number; reps: number } {
  if (set.done) return { weightKg: set.weightKg, reps: set.reps };
  const lifted = [...e.sets].reverse().find((s) => s.done);
  if (lifted) return { weightKg: lifted.weightKg, reps: lifted.reps };
  const before = e.last?.[e.sets.indexOf(set)] ?? e.last?.[e.last.length - 1];
  return { weightKg: set.weightKg, reps: before && before.weightKg === set.weightKg && before.reps > 0 ? before.reps : set.reps };
}

/** Where the saved draft points: its exercise and set, if that set is in this workout and still to do. */
export function draftTarget(exercises: SessionExercise[], draft: Draft | null) {
  for (const e of exercises) {
    const i = draft ? e.sets.findIndex((s) => s.id === draft.setId && !s.done) : -1;
    if (i >= 0) return { exercise: e, setIndex: i };
  }
  return null;
}

/** The next exercise after `from` that has sets left, wrapping round to the start. Null if there is none besides this one. */
export function nextPosition(exercises: SessionExercise[], from: number): number | null {
  const i = exercises.findIndex((e) => e.position === from);
  for (let k = 1; k < exercises.length; k++) {
    const e = exercises[(i + k) % exercises.length]!;
    if (hasLeft(e)) return e.position;
  }
  return null;
}

export function totals(exercises: SessionExercise[]) {
  let done = 0, total = 0, volumeKg = 0;
  for (const e of exercises) {
    for (const s of e.sets) {
      total += 1;
      if (s.done) {
        done += 1;
        volumeKg += s.weightKg * s.reps;
      }
    }
  }
  return { done, total, volumeKg };
}

export function skipped(exercises: SessionExercise[]) {
  return exercises.filter(hasLeft).map((e) => ({ name: e.name, left: e.sets.filter((s) => !s.done).length, of: e.sets.length }));
}

/** Percent change in volume against last time, rounded. Null when there is nothing to compare with. */
export function volumeChange(previousKg: number | null, currentKg: number): number | null {
  return previousKg === null || previousKg <= 0 ? null : Math.round(((currentKg - previousKg) / previousKg) * 100);
}

/** Rest left, in whole seconds rounded up as Android's own countdown shows it: every surface reads the same, and 0 only when it is over. */
export const restLeftMs = (rest: { endAt: number; totalMs: number } | null, now: number) => (rest ? Math.max(0, Math.ceil((rest.endAt - now) / 1000)) * 1000 : 0);

/** m:ss, or h:mm:ss from an hour up. */
export function clock(ms: number): string {
  const t = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
