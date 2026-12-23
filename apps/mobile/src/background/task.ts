import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { getApp } from '../db/open';
import { getHealthBridge, runHealthSync } from '../health/runtime';
import { syncWorkoutReminders } from '../notifications/schedule';
import { isOnboarded } from '../onboarding/save';
import { runServerSync } from '../sync/runtime';
import { runInBackground } from './run';

const TASK = 'kaizen-sync';
const EVERY_MIN = 15; // the shortest the phone allows; it decides the real moment, and waits longer to save battery

// Defined when the file loads (index.ts), because the phone can start the JavaScript for this without showing any screen.
TaskManager.defineTask(TASK, async () => {
  try {
    const app = await getApp();
    const ok = await runInBackground({
      onboarded: () => isOnboarded(app.db),
      granted: async () => {
        const bridge = getHealthBridge();
        return bridge && (await bridge.status()) === 'available' ? bridge.granted() : [];
      },
      health: () => runHealthSync(app),
      server: () => runServerSync(app),
      reminders: () => syncWorkoutReminders(app.db),
    });
    return ok ? BackgroundTask.BackgroundTaskResult.Success : BackgroundTask.BackgroundTaskResult.Failed;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/** Asks the phone to run the sync now and then while the app is closed. Safe to call on every open. */
export const startBackgroundSync = () => BackgroundTask.registerTaskAsync(TASK, { minimumInterval: EVERY_MIN }).catch(() => undefined);
