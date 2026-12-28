import type { App } from '../db/open';
import { createNativeBridge } from './bridge';
import { isCatchingUp } from '../sync/engine';
import { createSyncScheduler } from './scheduler';
import { syncHealth, type SyncReport } from './sync';
import type { HealthBridge } from './types';

let bridge: HealthBridge | null | undefined;
/** The Health Connect bridge, or null on a device that has none. Created once. */
export function getHealthBridge(): HealthBridge | null {
  if (bridge === undefined) bridge = createNativeBridge();
  return bridge;
}

let lastReport: SyncReport | null = null;
export const lastHealthSyncReport = () => lastReport;

let scheduler: ReturnType<typeof createSyncScheduler> | null = null;
function schedulerFor(app: App) {
  return (scheduler ??= createSyncScheduler(async () => {
    const b = getHealthBridge();
    // Until an account's history has arrived, an import could add weigh-ins and workouts it already holds. The layout asks again after.
    if (!b || (await isCatchingUp(app.db))) return;
    lastReport = await syncHealth({ bridge: b, db: app.db, store: app.store, now: Date.now() });
  }, 2000)); // 2 seconds after a workout or meal is saved, as the plan says
}

/** Sync soon (2 s from now, merging repeated asks). Call after saving a meal, workout or weigh-in. */
export const scheduleHealthSync = (app: App) => schedulerFor(app).schedule();
/** Sync now: on app open and when the app comes back to the front. */
export const runHealthSync = (app: App) => schedulerFor(app).runNow();
