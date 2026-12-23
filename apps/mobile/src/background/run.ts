import type { Permission } from '../health/types';

export interface BackgroundJobs {
  onboarded(): Promise<boolean>;
  granted(): Promise<Permission[]>;
  health(): Promise<unknown>;
  server(): Promise<unknown>;
  reminders(): Promise<unknown>;
}

/**
 * One run with the app closed. Health goes first, so the steps it finds reach the server in the same run; reminders go last,
 * because a sync can move a training day. Each part is tried on its own. Returns false if any part failed.
 */
export async function runInBackground(jobs: BackgroundJobs): Promise<boolean> {
  if (!(await jobs.onboarded())) return true;
  let ok = true;
  const attempt = async (part: () => Promise<unknown>) => {
    try {
      await part();
    } catch {
      ok = false; // the next run tries again
    }
  };
  // "Update with the app closed" is its own permission on Android; without it Health Connect refuses to answer.
  await attempt(async () => (await jobs.granted()).includes('read:background') && (await jobs.health()));
  await attempt(jobs.server);
  await attempt(jobs.reminders);
  return ok;
}
