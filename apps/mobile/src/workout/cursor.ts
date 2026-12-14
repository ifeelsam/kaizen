import type { Rest, SessionExercise } from './db';

const hasLeft = (e: SessionExercise) => e.sets.some((s) => !s.done);

/** The exercise being worked on: the chosen one while it has sets left, else the first with sets left. Null when all done. */
export function currentPosition(exercises: SessionExercise[], chosen: number | null): number | null {
  const pick = exercises.find((e) => e.position === chosen);
  if (pick && hasLeft(pick)) return pick.position;
  return exercises.find(hasLeft)?.position ?? null;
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

export const restLeftMs = (rest: Rest | null, now: number) => (rest ? Math.max(0, rest.endAt - now) : 0);

/** m:ss, or h:mm:ss from an hour up. */
export function clock(ms: number): string {
  const t = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
