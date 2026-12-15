import type { SyncRecord } from '@fitness/api';
import { SYNCED_TABLES } from '../db/migrations';
import type { Db } from '../db/types';
import { applyRecords } from './apply';
import type { SyncReport, Transport } from './types';

const PAGE = 500;
const PUSH_BATCH = 400;
const RESERVED = new Set(['id', 'updated_at', 'deleted', 'seq']);

const CURSOR = 'sync_cursor';
const LAST_SYNC = 'sync_last_at';

async function getState(db: Db, key: string) {
  return (await db.all<{ value: string }>('SELECT value FROM local_state WHERE key = ?', [key]))[0]?.value ?? null;
}
const setState = (db: Db, key: string, value: string) =>
  db.run('INSERT INTO local_state (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [key, value]);

/** When this phone last finished a sync with the server, or null. */
export async function lastSyncAt(db: Db): Promise<number | null> {
  const v = await getState(db, LAST_SYNC);
  return v === null ? null : Number(v);
}

/**
 * Call when the phone is connected to a server account (a new one, or a different one). Forgets the pull position and
 * queues every row, so what is already on the phone goes up and what is on the server comes down.
 */
export async function connectAccount(db: Db, now: number): Promise<void> {
  await db.transaction(async () => {
    await db.run('DELETE FROM local_state WHERE key IN (?, ?)', [CURSOR, LAST_SYNC]);
    for (const table of SYNCED_TABLES) {
      await db.run(`INSERT INTO outbox (table_name, row_id, queued_at) SELECT '${table}', id, ? FROM ${table} WHERE 1 ON CONFLICT (table_name, row_id) DO UPDATE SET queued_at = excluded.queued_at`, [now]);
    }
  });
}

/** Forgets the server: stops syncing and clears the position. The data stays on the phone. */
export async function disconnectAccount(db: Db): Promise<void> {
  await db.run('DELETE FROM local_state WHERE key IN (?, ?)', [CURSOR, LAST_SYNC]);
}

/** One sync round: push what changed here, then pull what changed elsewhere. Safe to run again at any point. */
export async function syncOnce(db: Db, transport: Transport, opts: { now?: () => number } = {}): Promise<SyncReport> {
  const now = opts.now ?? Date.now;
  const report: SyncReport = { pushed: 0, pulled: 0, applied: 0, conflicts: 0, at: 0 };
  report.pushed = await push(db, transport);
  await pull(db, transport, report, now);
  report.at = now();
  await setState(db, LAST_SYNC, String(report.at));
  return report;
}

async function readRecord(db: Db, table: string, id: string): Promise<SyncRecord | null> {
  const [row] = await db.all<Record<string, string | number | null>>(`SELECT * FROM ${table} WHERE id = ?`, [id]);
  if (!row) return null;
  const data: Record<string, string | number | null> = {};
  for (const [k, v] of Object.entries(row)) if (!RESERVED.has(k)) data[k] = v;
  return { table: table as SyncRecord['table'], id, updated_at: row.updated_at as number, deleted: row.deleted === 1, data };
}

async function push(db: Db, transport: Transport): Promise<number> {
  const entries = await db.all<{ table_name: string; row_id: string; queued_at: number }>('SELECT table_name, row_id, queued_at FROM outbox ORDER BY queued_at, rowid');
  let pushed = 0;
  for (let i = 0; i < entries.length; i += PUSH_BATCH) {
    const records: SyncRecord[] = [];
    const sent: typeof entries = [];
    for (const e of entries.slice(i, i + PUSH_BATCH)) {
      const rec = (SYNCED_TABLES as readonly string[]).includes(e.table_name) ? await readRecord(db, e.table_name, e.row_id) : null;
      if (!rec) {
        await db.run('DELETE FROM outbox WHERE table_name = ? AND row_id = ? AND queued_at <= ?', [e.table_name, e.row_id, e.queued_at]);
        continue;
      }
      records.push(rec);
      sent.push(e);
    }
    if (records.length === 0) continue;
    const res = await transport.push(records);
    await db.transaction(async () => {
      for (const r of res.results) if (r.applied) await db.run(`UPDATE ${r.table} SET seq = ? WHERE id = ?`, [r.seq, r.id]);
      // Only entries not touched since we read them: a row edited while the push was in flight stays queued.
      for (const e of sent) await db.run('DELETE FROM outbox WHERE table_name = ? AND row_id = ? AND queued_at <= ?', [e.table_name, e.row_id, e.queued_at]);
    });
    pushed += records.length;
  }
  return pushed;
}

async function pull(db: Db, transport: Transport, report: SyncReport, now: () => number): Promise<void> {
  let since = Number((await getState(db, CURSOR)) ?? 0);
  // A set can arrive before the session it belongs to, so foreign keys are off while rows are applied.
  await db.exec('PRAGMA foreign_keys = OFF');
  try {
    for (;;) {
      const page = await transport.pull(since, PAGE);
      // A page and the cursor move together: if anything fails, the next run starts from the last page that landed.
      const r = await db.transaction(async () => {
        const out = await applyRecords(db, page.records, now());
        await setState(db, CURSOR, String(page.next_seq));
        return out;
      });
      report.pulled += page.records.length;
      report.applied += r.applied;
      report.conflicts += r.conflicts;
      if (!page.has_more) break;
      if (page.next_seq <= since) throw new Error('The server says there is more but the sync position is not advancing.');
      since = page.next_seq;
    }
  } finally {
    await db.exec('PRAGMA foreign_keys = ON');
  }
}
