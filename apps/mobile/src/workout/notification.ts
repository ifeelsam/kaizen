import type { ActiveSnapshot } from './snapshot';

/** What the Android "workout running" notification says. The clock ticks on the phone's side, so nothing here needs updating each second. */
export interface OngoingNotification {
  sessionId: string;
  title: string;
  text: string;
  /** A clock the notification draws itself: counting up from `atMs`, or down to it. Null when there is none to show. */
  chronometer: { atMs: number; countDown: boolean } | null;
}

export function notificationFor(s: ActiveSnapshot, load: (kg: number) => string): OngoingNotification {
  const exercise = s.currentExerciseName;
  if (s.rest) {
    return {
      sessionId: s.id,
      title: 'Resting',
      text: s.next ? `Next: set ${s.next.setNumber}, ${load(s.next.weightKg)} × ${s.next.reps}` : 'Nothing left: finish up',
      chronometer: { atMs: s.rest.endAt, countDown: true },
    };
  }
  return {
    sessionId: s.id,
    title: exercise ?? s.name,
    text: exercise && s.setCount > 0 ? `${s.name} · set ${s.setNumber} of ${s.setCount}` : 'Workout in progress',
    // A reopened workout keeps its original length, so it does not tick.
    chronometer: s.endedAt === null ? { atMs: s.startedAt, countDown: false } : null,
  };
}
