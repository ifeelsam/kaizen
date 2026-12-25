import { currentPosition, currentSetIndex, draftTarget, restLeftMs, startFrom } from './cursor';
import type { Draft, Rest, SessionData } from './db';

/** A workout left running with nothing logged for this long gets a "finish or discard?" question on the next open. */
export const STALE_AFTER_MS = 3 * 3600_000;

export const isStale = (lastActivityAt: number, now: number) => now - lastActivityAt > STALE_AFTER_MS;

export interface ActiveSnapshot {
  id: string;
  name: string;
  programDayId: string | null;
  startedAt: number;
  endedAt: number | null;
  /** The workout's clock: from the start to now, or to the original end for a finished workout reopened for editing. */
  elapsedMs: number;
  /** 1-based number of the exercise being worked on, and how many there are. */
  exerciseNumber: number;
  exerciseCount: number;
  /** For each exercise, the fraction of its sets that are done. */
  segments: number[];
  currentExerciseId: string | null;
  currentExerciseName: string | null;
  /** 1-based number of the set being worked on, and how many the exercise has. */
  setNumber: number;
  setCount: number;
  setsDone: number;
  setsTotal: number;
  /** Set while resting. `endAt` lets a screen count down on its own clock between reloads. */
  rest: { endAt: number; leftMs: number; totalMs: number } | null;
  /** When the draft was last changed, on any surface. */
  draftAt: number;
  /** The set to do now (or after the rest) and its numbers. */
  next: { setNumber: number; weightKg: number; reps: number } | null;
}

/**
 * What every screen shows about a running workout. It is worked out from the session as stored (and the rest end time),
 * so Today, the workout bar and the Train tab always agree, and a workout that was left while the app was closed is right on return.
 */
export function activeSnapshot(session: SessionData, rest: Rest | null, now: number, draft: Draft | null = null): ActiveSnapshot {
  const exs = session.exercises;
  const target = draftTarget(exs, draft);
  const pos = target?.exercise.position ?? currentPosition(exs, null);
  const current = (pos !== null ? exs.find((e) => e.position === pos) : undefined) ?? exs[exs.length - 1];
  const setIdx = target?.setIndex ?? (current ? currentSetIndex(current.sets, null) : -1);
  const resting = rest !== null && rest.endAt > now;

  const nextSet = current && setIdx >= 0 ? current.sets[setIdx] : undefined;

  const from = target ? draft! : current && nextSet ? startFrom(current, nextSet) : null;

  const setsTotal = exs.reduce((n, e) => n + e.sets.length, 0);
  const setsDone = exs.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0);

  return {
    id: session.id,
    name: session.name,
    programDayId: session.programDayId,
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    elapsedMs: Math.max(0, (session.endedAt ?? now) - session.startedAt),
    exerciseNumber: current ? exs.indexOf(current) + 1 : 0,
    exerciseCount: exs.length,
    segments: exs.map((e) => (e.sets.length ? e.sets.filter((s) => s.done).length / e.sets.length : 0)),
    currentExerciseId: current?.exerciseId ?? null,
    currentExerciseName: current?.name ?? null,
    setNumber: setIdx + 1,
    setCount: current?.sets.length ?? 0,
    setsDone,
    setsTotal,
    rest: resting ? { endAt: rest.endAt, leftMs: rest.endAt - now, totalMs: rest.totalMs } : null,
    draftAt: target ? draft!.at : 0,
    next: from ? { setNumber: setIdx + 1, weightKg: from.weightKg, reps: from.reps } : null,
  };
}

/** The workout's clock at `now`, for a screen that ticks every second between reloads. */
export const elapsedAt = (s: ActiveSnapshot, now: number) => Math.max(0, (s.endedAt ?? now) - s.startedAt);

/** Rest left at `now`, or 0 once it has run out. */
export const restLeftAt = (s: ActiveSnapshot, now: number) => restLeftMs(s.rest, now);
