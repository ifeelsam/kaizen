import type { Db } from '../db/types';
import { activeSession, getDraft, getRest, loadSession } from './db';
import { activeSnapshot, type ActiveSnapshot } from './snapshot';

export interface ActiveWorkout {
  snapshot: ActiveSnapshot;
  /** When a set was last logged or changed (or the workout started): what "nothing logged for hours" is measured from. */
  lastActivityAt: number;
}

/** The workout that is running now, if any, as every screen should see it. A reopened (edited) workout counts. */
export async function loadActiveWorkout(db: Db, now: number): Promise<ActiveWorkout | null> {
  const running = await activeSession(db);
  if (!running) return null;
  const session = await loadSession(db, running.id);
  const [last] = await db.all<{ at: number | null }>('SELECT MAX(updated_at) AS at FROM sets WHERE session_id = ?', [running.id]);
  return { snapshot: activeSnapshot(session, await getRest(db), now, await getDraft(db)), lastActivityAt: Math.max(session.startedAt, last?.at ?? 0) };
}
