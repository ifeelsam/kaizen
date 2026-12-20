import { AppState } from 'react-native';
import type { App } from '../db/open';
import { MIGRATIONS } from '../db/migrations';
import { createSyncScheduler } from '../health/scheduler';
import { cancelAllNotifications } from '../notifications/schedule';
import { deleteAllPhotos } from '../progress/photos';
import { eraseAllData } from '../settings/erase';
import { deleteAccountRemote, signOutRemote } from './account';
import { clearConnection, loadConnection, saveConnection } from './connectionStore';
import { connectAccount, disconnectAccount, lastSyncAt, syncOnce } from './engine';
import { httpTransport, type Connection } from './http';
import { getSyncStatus, setSyncStatus } from './status';
import { SyncError } from './types';

/** The app's local schema version, sent with every sync so the server can ask the right side to update. */
export const APP_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]!.version;

const SOON_MS = 2000; // after a workout, meal or weigh-in is saved
const EVERY_MS = 15 * 60 * 1000; // while the app is open
const RETRY_MS = 60 * 1000; // after a failure that may pass (offline, server restarting)

let conn: Connection | null | undefined;
async function connection() {
  if (conn === undefined) conn = await loadConnection();
  return conn;
}

let retryTimer: ReturnType<typeof setTimeout> | null = null;
const cancelRetry = () => {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
};

async function runOnce(app: App) {
  const c = await connection();
  if (!c) {
    setSyncStatus({ state: 'off', server: null, userName: null, error: null });
    return;
  }
  setSyncStatus({ state: 'syncing', server: c.url, userName: c.userName });
  try {
    const report = await syncOnce(app.db, httpTransport(c, APP_SCHEMA_VERSION));
    setSyncStatus({ state: 'idle', lastAt: report.at, error: null, dataVersion: getSyncStatus().dataVersion + (report.applied > 0 ? 1 : 0) });
  } catch (e) {
    const error = e instanceof SyncError ? { code: e.code, message: e.message } : { code: 'unknown', message: e instanceof Error ? e.message : 'Sync failed.' };
    setSyncStatus({ state: 'error', error });
    // A dead token or a version mismatch will not fix itself; anything else might.
    if (!['unauthorized', 'app_too_old', 'server_too_old'].includes(error.code)) {
      cancelRetry();
      retryTimer = setTimeout(() => void runServerSync(app), RETRY_MS);
    }
  }
}

let scheduler: ReturnType<typeof createSyncScheduler> | null = null;
const schedulerFor = (app: App) => (scheduler ??= createSyncScheduler(() => runOnce(app), SOON_MS));

/** Sync soon (2 s from now, merging repeated asks). The store calls this after every save. */
export const scheduleServerSync = (app: App) => schedulerFor(app).schedule();
/** Sync now, one at a time. */
export const runServerSync = (app: App) => schedulerFor(app).runNow();

/** Loads what is saved and syncs on open, when the app comes to the front, and every 15 minutes while it is open. */
export function startServerSync(app: App): () => void {
  void (async () => {
    const c = await connection();
    setSyncStatus({ state: c ? 'idle' : 'off', server: c?.url ?? null, userName: c?.userName ?? null, lastAt: await lastSyncAt(app.db) });
    if (c) void runServerSync(app);
  })();
  const sub = AppState.addEventListener('change', (s) => s === 'active' && void runServerSync(app));
  const timer = setInterval(() => void runServerSync(app), EVERY_MS);
  return () => {
    sub.remove();
    clearInterval(timer);
    cancelRetry();
  };
}

/** Connects this phone to a server account: keeps the token safe, queues everything here, and syncs. Resolves when the first sync is done. */
export async function connectToServer(app: App, c: Connection): Promise<void> {
  await saveConnection(c);
  conn = c;
  await connectAccount(app.db, Date.now());
  setSyncStatus({ state: 'idle', server: c.url, userName: c.userName, lastAt: null, error: null });
  await runServerSync(app);
  const s = getSyncStatus();
  if (s.state === 'error' && s.error) throw new SyncError(s.error.code, s.error.message);
}

/** Signs out here and on the server. Everything stays on the phone; it just stops syncing. */
export async function disconnectFromServer(app: App): Promise<void> {
  const c = await connection();
  if (c) await signOutRemote(c);
  cancelRetry();
  await clearConnection();
  conn = null;
  await disconnectAccount(app.db);
  setSyncStatus({ state: 'off', server: null, userName: null, lastAt: null, error: null });
}

/**
 * Deletes everything: the account on the server (if connected) with all its data and phones, then everything on this phone.
 * The server goes first: if it cannot be reached or refuses, this throws and nothing has been deleted anywhere.
 */
export async function deleteEverything(app: App): Promise<void> {
  const c = await connection();
  if (c) await deleteAccountRemote(c);
  cancelRetry();
  await clearConnection();
  conn = null;
  await eraseAllData(app.db);
  deleteAllPhotos();
  await cancelAllNotifications().catch(() => {}); // the data is gone either way; a stray reminder is the only risk
  setSyncStatus({ state: 'off', server: null, userName: null, lastAt: null, error: null });
}

export const currentConnection = connection;
