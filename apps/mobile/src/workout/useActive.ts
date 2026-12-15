import { useEffect, useSyncExternalStore } from 'react';
import type { Db } from '../db/types';
import { useAppState } from '../state';
import { loadActiveWorkout, type ActiveWorkout } from './active';

interface State {
  active: ActiveWorkout | null;
  /** When `active` was read. A screen counts on from here with `elapsedAt` and `restLeftAt`. */
  at: number;
}

// One reader for every screen that shows the running workout (Today, the workout bar, the Train tab), so they always agree
// and the database is asked once a second, not once a second per screen.
let state: State = { active: null, at: Date.now() };
let db: Db | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

export async function refreshActiveWorkout(): Promise<void> {
  if (!db) return;
  const at = Date.now();
  const active = await loadActiveWorkout(db, at);
  state = { active, at };
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  if (!timer) timer = setInterval(() => void refreshActiveWorkout(), 1000);
  return () => {
    listeners.delete(l);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

export function useActiveWorkout(): State {
  const { app } = useAppState();
  useEffect(() => {
    db = app.db;
    void refreshActiveWorkout();
  }, [app]);
  return useSyncExternalStore(subscribe, () => state);
}
