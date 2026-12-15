// Workouts done in other apps arrive from Health Connect, and the same walk can come twice (two apps recording it, or two
// sources). Before showing them, walks that are really the same one are merged.

export interface OutsideActivity {
  id: string;
  /** The kind of workout, such as 'walking' or 'running'. Different kinds are never merged. */
  kind: string;
  title: string | null;
  /** ms since epoch */
  startedAt: number;
  endedAt: number;
}

const length = (x: OutsideActivity) => Math.max(0, x.endedAt - x.startedAt);
const hasTitle = (x: OutsideActivity) => !!x.title && x.title.trim() !== '';

/** The same workout: same kind, and the shared time is more than `threshold` (80%) of the shorter one. */
function sameWorkout(x: OutsideActivity, y: OutsideActivity, threshold: number): boolean {
  if (x.kind !== y.kind) return false;
  const shorter = Math.min(length(x), length(y));
  const shared = Math.min(x.endedAt, y.endedAt) - Math.max(x.startedAt, y.startedAt);
  if (shorter === 0) return x.startedAt === y.startedAt && x.endedAt === y.endedAt; // a point in time: the same instant
  return shared / shorter > threshold;
}

/** True if `x` has more detail than `y`: a title, then more length. On a tie the one seen first stays, and the input is sorted by start time then id, so the choice never depends on arrival order. */
function moreDetail(x: OutsideActivity, y: OutsideActivity): boolean {
  if (hasTitle(x) !== hasTitle(y)) return hasTitle(x);
  return length(x) > length(y);
}

/** Merges duplicates, keeping the one with more detail. Returns the rest in time order. */
export function mergeDuplicateActivities<T extends OutsideActivity>(activities: T[], threshold = 0.8): T[] {
  const kept: T[] = [];
  for (const a of [...activities].sort((p, q) => p.startedAt - q.startedAt || (p.id < q.id ? -1 : 1))) {
    const i = kept.findIndex((k) => sameWorkout(k, a, threshold));
    if (i < 0) kept.push(a);
    else if (moreDetail(a, kept[i]!)) kept[i] = a;
  }
  return kept.sort((p, q) => p.startedAt - q.startedAt);
}
