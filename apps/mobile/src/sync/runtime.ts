import { AppState } from 'react-native';
import type { App } from '../db/open';
import { MIGRATIONS } from '../db/migrations';
import { createSyncScheduler } from '../health/scheduler';
import { cancelAllNotifications } from '../notifications/schedule';
import { deleteAllPhotos } from '../progress/photos';
import { eraseAllData } from '../settings/erase';
import { deleteAccountRemote, signOutRemote } from './account';
import { clearConnection, loadConnection, saveConnection } from './connectionStore';
import { connectAccount, disconnectAccount, isCatchingUp, isPaused, lastSyncAt, receivePlan, setPaused, syncOnce } from './engine';
import { httpTransport, type Connection } from './http';
import { replay, type Found } from './preview';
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

/** Hears the table of every row the running sync sends or receives. Only the connect screen listens. */
let onRows: ((tables: string[]) => void) | undefined;
/** What the review of an account read, until the first sync has used it. Only in memory: after a restart it is downloaded again. */
let alreadyRead: Found['pages'] | null = null;
/** Rows expected and received while an account opened on this phone catches up. */
let coming: { total: number; got: number } | null = null;
function countRows(n: number) {
  if (!coming || !getSyncStatus().catchingUp) return;
  coming.got += n;
  setSyncStatus({ catchingUp: { percent: Math.min(99, Math.floor((coming.got / Math.max(1, coming.total)) * 100)) } });
}

async function runOnce(app: App) {
  const c = await connection();
  if (!c) {
    setSyncStatus({ state: 'off', server: null, userName: null, error: null });
    return;
  }
  setSyncStatus({ state: 'syncing', server: c.url, userName: c.userName });
  const transport = httpTransport(c, APP_SCHEMA_VERSION);
  try {
    const report = await syncOnce(app.db, alreadyRead ? replay(alreadyRead, transport) : transport, {
      onRows: (t) => {
        onRows?.(t);
        countRows(t.length);
      },
    });
    alreadyRead = null;
    setSyncStatus({ state: 'idle', lastAt: report.at, error: null, catchingUp: null, dataVersion: getSyncStatus().dataVersion + (report.applied > 0 ? 1 : 0) });
  } catch (e) {
    const error = e instanceof SyncError ? { code: e.code, message: e.message } : { code: 'unknown', message: e instanceof Error ? e.message : 'Sync failed.' };
    setSyncStatus({ state: 'error', error });
    // A dead token or a version mismatch will not fix itself; anything else might.
    if (!['unauthorized', 'app_too_old', 'server_too_old'].includes(error.code)) {
      cancelRetry();
      retryTimer = setTimeout(() => void autoSync(app), RETRY_MS);
    }
  }
}

let scheduler: ReturnType<typeof createSyncScheduler> | null = null;
const schedulerFor = (app: App) => (scheduler ??= createSyncScheduler(() => runOnce(app), SOON_MS));

/** Sync soon (2 s from now, merging repeated asks). The store calls this after every save. */
export const scheduleServerSync = (app: App) => void isPaused(app.db).then((off) => off || schedulerFor(app).schedule());
/** Sync now, one at a time, because the person asked. */
export const runServerSync = (app: App) => schedulerFor(app).runNow();
/** Every sync nobody asked for: does nothing while "Automatic sync" is off. */
export const autoSync = async (app: App) => {
  if (!(await isPaused(app.db))) await runServerSync(app);
};
export async function setAutoSync(app: App, on: boolean): Promise<void> {
  await setPaused(app.db, !on);
  setSyncStatus({ paused: !on });
  if (on) await runServerSync(app);
}

/** Loads what is saved and syncs on open, when the app comes to the front, and every 15 minutes while it is open. */
export function startServerSync(app: App): () => void {
  void (async () => {
    const c = await connection();
    setSyncStatus({ state: c ? 'idle' : 'off', server: c?.url ?? null, userName: c?.userName ?? null, lastAt: await lastSyncAt(app.db), paused: await isPaused(app.db), catchingUp: (await isCatchingUp(app.db)) ? { percent: null } : null });
    if (c) void autoSync(app);
  })();
  const sub = AppState.addEventListener('change', (s) => s === 'active' && void autoSync(app));
  const timer = setInterval(() => void autoSync(app), EVERY_MS);
  return () => {
    sub.remove();
    clearInterval(timer);
    cancelRetry();
  };
}

/** Syncs now and reports the rows as they move. Throws if it did not finish; calling it again carries on from there. */
export async function syncWithProgress(app: App, hear: (tables: string[]) => void): Promise<void> {
  onRows = hear;
  try {
    await runServerSync(app);
  } finally {
    onRows = undefined;
  }
  const s = getSyncStatus();
  if (s.state === 'error' && s.error) throw new SyncError(s.error.code, s.error.message);
}

/** Connects this phone to a server account: keeps the token safe, queues everything here, and syncs. Resolves when the first sync is done. */
export async function connectToServer(app: App, c: Connection, found: Found, hear: (tables: string[]) => void): Promise<void> {
  alreadyRead = found.pages;
  await saveConnection(c);
  conn = c;
  await connectAccount(app.db, Date.now());
  setSyncStatus({ state: 'idle', server: c.url, userName: c.userName, lastAt: null, error: null, paused: false, catchingUp: null });
  await syncWithProgress(app, hear);
}

/**
 * Opens an account on a phone that holds nothing yet. Resolves as soon as its plan is here, which needs no network: the
 * review already read it. The history follows in the background, and is tried again by itself if that is cut off.
 */
export async function openAccount(app: App, c: Connection, found: Found): Promise<void> {
  await connectAccount(app.db, Date.now());
  await receivePlan(app.db, found.planRecords, Date.now());
  await saveConnection(c);
  conn = c;
  alreadyRead = found.pages;
  coming = { total: found.rows.plan + found.rows.logs + found.rows.body, got: 0 };
  setSyncStatus({ state: 'idle', server: c.url, userName: c.userName, lastAt: null, error: null, paused: false, catchingUp: { percent: 0 }, dataVersion: getSyncStatus().dataVersion + 1 });
  void runServerSync(app);
}

/** Signs out here and on the server. Everything stays on the phone; it just stops syncing. */
export async function disconnectFromServer(app: App): Promise<void> {
  const c = await connection();
  if (c) await signOutRemote(c);
  cancelRetry();
  await clearConnection();
  conn = null;
  alreadyRead = null; // it belongs to that account
  await disconnectAccount(app.db);
  setSyncStatus({ state: 'off', server: null, userName: null, lastAt: null, error: null, paused: false, catchingUp: null });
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
  alreadyRead = null; // it belongs to that account
  await eraseAllData(app.db);
  deleteAllPhotos();
  await cancelAllNotifications().catch(() => {}); // the data is gone either way; a stray reminder is the only risk
  setSyncStatus({ state: 'off', server: null, userName: null, lastAt: null, error: null, paused: false, catchingUp: null });
}

export const currentConnection = connection;
