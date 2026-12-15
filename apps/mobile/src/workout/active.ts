import type { Db } from '../db/types';

export interface ActiveWorkout {
  id: string;
  name: string;
  startedAt: number;
  /** Set on a finished workout that was reopened for editing: its clock stays at the original length. */
  endedAt: number | null;
}

/** The workout that is running now, if any. A reopened (edited) workout counts: it is running again. */
export async function loadActiveWorkout(db: Db): Promise<ActiveWorkout | null> {
  const [r] = await db.all<{ id: string; name: string; started_at: number; ended_at: number | null }>("SELECT id, name, started_at, ended_at FROM sessions WHERE status = 'active' AND deleted = 0 ORDER BY started_at DESC LIMIT 1");
  return r ? { id: r.id, name: r.name, startedAt: r.started_at, endedAt: r.ended_at } : null;
}
