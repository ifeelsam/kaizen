import type { SyncRecord } from '@fitness/api';
import { SYNCED_TABLES } from '../db/migrations';
import type { Db, Value } from '../db/types';
import { merge } from './merge';

/**
 * Tables where only one live row may exist per slot, matching the unique indexes in the local schema. Two phones can each
 * create a row for the same slot with different ids; both reach every phone, so one has to give way. `column: null` means
 * one live row for the whole table (the profile).
 */
const ONE_LIVE_PER: Record<string, { column: string | null }> = {
  profile: { column: null },
  schedule_overrides: { column: 'date' },
  daily_steps: { column: 'date' },
  food_favourites: { column: 'food_id' },
};

const RESERVED = new Set(['id', 'updated_at', 'deleted', 'seq']);

export interface ApplyResult {
  applied: number;
  conflicts: number;
}

const toValue = (v: unknown): Value => {
  if (v === null || v === undefined) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number' || typeof v === 'string') return v;
  return JSON.stringify(v);
};

const queue = (db: Db, table: string, id: string, at: number) =>
  db.run('INSERT INTO outbox (table_name, row_id, queued_at) VALUES (?, ?, ?) ON CONFLICT (table_name, row_id) DO UPDATE SET queued_at = excluded.queued_at', [table, id, at]);

/**
 * Applies rows received from the server to the local database, with no outbox entries (they came from the server, so
 * there is nothing to send back). Call inside a transaction, with foreign keys off: a set can arrive before its session.
 */
export async function applyRecords(db: Db, records: SyncRecord[], now: number): Promise<ApplyResult> {
  const columns = new Map<string, Set<string>>();
  const colsOf = async (table: string) => {
    let c = columns.get(table);
    if (!c) columns.set(table, (c = new Set((await db.all<{ name: string }>(`PRAGMA table_info(${table})`)).map((r) => r.name))));
    return c;
  };
  const result: ApplyResult = { applied: 0, conflicts: 0 };

  for (const rec of records) {
    // A table this app does not have (a newer server): skip it, but still move on.
    if (!(SYNCED_TABLES as readonly string[]).includes(rec.table)) continue;
    const table = rec.table;
    const known = await colsOf(table);
    const [local] = await db.all<{ updated_at: number; deleted: number; seq: number | null }>(`SELECT updated_at, deleted, seq FROM ${table} WHERE id = ?`, [rec.id]);

    const { keep, changed } = merge(local ? { updated_at: local.updated_at, deleted: !!local.deleted } : null, { updated_at: rec.updated_at, deleted: rec.deleted });
    if (!changed) {
      // Our own push coming back (same version): just learn its seq.
      if (local && local.updated_at === rec.updated_at && !!local.deleted === rec.deleted && local.seq !== rec.seq) {
        await db.run(`UPDATE ${table} SET seq = ? WHERE id = ?`, [rec.seq ?? null, rec.id]);
      }
      continue;
    }

    let deleted = keep.deleted;
    let updatedAt = keep.updated_at;
    let sendBack = false;

    const rule = ONE_LIVE_PER[table];
    if (rule && !deleted) {
      const slot = rule.column ? rec.data[rule.column] : undefined;
      if (!rule.column || slot !== undefined) {
        const others = await db.all<{ id: string; updated_at: number }>(
          `SELECT id, updated_at FROM ${table} WHERE deleted = 0 AND id <> ?${rule.column ? ` AND ${rule.column} = ?` : ''}`,
          rule.column ? [rec.id, toValue(slot)] : [rec.id],
        );
        // Newest wins; on an exact tie the larger id, so every phone picks the same row.
        const beats = (o: { id: string; updated_at: number }) => updatedAt > o.updated_at || (updatedAt === o.updated_at && rec.id > o.id);
        if (others.length > 0) result.conflicts += 1;
        if (others.every(beats)) {
          for (const o of others) {
            const at = Math.max(now, o.updated_at + 1);
            await db.run(`UPDATE ${table} SET deleted = 1, updated_at = ? WHERE id = ?`, [at, o.id]);
            await queue(db, table, o.id, at);
          }
        } else {
          // The incoming row lost. Keep it as a tombstone and tell the server, so every phone ends the same way.
          deleted = true;
          updatedAt = Math.max(now, rec.updated_at + 1);
          sendBack = true;
        }
      }
    }

    const data: Record<string, Value> = {};
    for (const [k, v] of Object.entries(rec.data)) if (known.has(k) && !RESERVED.has(k)) data[k] = toValue(v);
    const cols = ['id', 'updated_at', 'deleted', 'seq', ...Object.keys(data)];
    const vals: Value[] = [rec.id, updatedAt, deleted ? 1 : 0, rec.seq ?? null, ...Object.values(data)];
    await db.run(
      `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) ON CONFLICT (id) DO UPDATE SET ${cols.slice(1).map((c) => `${c} = excluded.${c}`).join(', ')}`,
      vals,
    );
    if (sendBack) await queue(db, table, rec.id, updatedAt);
    else await db.run('DELETE FROM outbox WHERE table_name = ? AND row_id = ?', [table, rec.id]); // the server's version is now ours
    result.applied += 1;
  }
  return result;
}
