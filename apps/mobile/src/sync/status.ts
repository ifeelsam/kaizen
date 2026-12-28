/** What the screens show about syncing. A tiny store so any screen can subscribe without prop drilling. */
export interface SyncStatus {
  /** off = no server connected. */
  state: 'off' | 'idle' | 'syncing' | 'error';
  server: string | null;
  userName: string | null;
  lastAt: number | null;
  error: { code: string; message: string } | null;
  /** "Automatic sync" is off: only "Sync now" syncs. */
  paused: boolean;
  /** The history of an account opened on this phone is still on its way: percent done, or null when that is not known (after a restart). */
  catchingUp: { percent: number | null } | null;
  /** Goes up whenever a sync changed local data, so screens know to reload. */
  dataVersion: number;
}

let status: SyncStatus = { state: 'off', server: null, userName: null, lastAt: null, error: null, paused: false, catchingUp: null, dataVersion: 0 };
const listeners = new Set<() => void>();

export const getSyncStatus = () => status;
export function setSyncStatus(patch: Partial<SyncStatus>) {
  status = { ...status, ...patch };
  listeners.forEach((l) => l());
}
export function subscribeSyncStatus(l: () => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}
