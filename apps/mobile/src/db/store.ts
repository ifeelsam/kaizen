import { SYNCED_TABLES } from './migrations';
import { createUuidv7 } from '@fitness/stats';
import type { Db, Value } from './types';

type Row = Record<string, Value>;
const RESERVED = ['id', 'updated_at', 'deleted', 'seq'];

export interface Tx {
  /** Inserts a row with a new UUIDv7, queues it in the outbox, returns the id. */
  insert(table: string, values: Row): Promise<string>;
  update(table: string, id: string, patch: Row): Promise<void>;
  /** Soft delete. There is no hard delete: the tombstone has to reach the server. */
  remove(table: string, id: string): Promise<void>;
}

export interface Store extends Tx {
  /** Runs several writes as one transaction: all of them land, with their outbox entries, or none do. */
  batch<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
}

// Every write goes through here so it is also recorded in the outbox, in the same transaction.
// Rows pulled from the server are applied in src/sync/apply.ts, which skips the outbox on purpose.
// `onWrite` runs after every completed write (not on failure), so the app can schedule a sync.
export function createStore(db: Db, opts: { now?: () => number; newId?: (ms: number) => string; onWrite?: () => void } = {}): Store {
  const now = opts.now ?? Date.now;
  const newId = opts.newId ?? createUuidv7();
  const columns = new Map<string, Set<string>>();

  async function cols(table: string) {
    if (!(SYNCED_TABLES as readonly string[]).includes(table)) throw new Error(`${table} is not a synced table`);
    let c = columns.get(table);
    if (!c) {
      c = new Set((await db.all<{ name: string }>(`PRAGMA table_info(${table})`)).map((r) => r.name));
      columns.set(table, c);
    }
    return c;
  }

  async function check(table: string, values: Row, allowReserved: boolean) {
    const known = await cols(table);
    for (const k of Object.keys(values)) {
      if (!known.has(k)) throw new Error(`${table} has no column ${k}`);
      if (!allowReserved && RESERVED.includes(k)) throw new Error(`${k} cannot be set`);
    }
  }

  const queue = (table: string, id: string, at: number) =>
    db.run('INSERT INTO outbox (table_name, row_id, queued_at) VALUES (?, ?, ?) ON CONFLICT (table_name, row_id) DO UPDATE SET queued_at = excluded.queued_at', [table, id, at]);

  // updated_at only ever moves forward, so a clock that steps back cannot lose a later edit to last-write-wins.
  async function touch(table: string, id: string, set: Row) {
    const [prev] = await db.all<{ updated_at: number }>(`SELECT updated_at FROM ${table} WHERE id = ?`, [id]);
    if (!prev) throw new Error(`${table} ${id} not found`);
    const at = Math.max(now(), prev.updated_at + 1);
    const all: Row = { ...set, updated_at: at };
    const keys = Object.keys(all);
    await db.run(`UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, [...keys.map((k) => all[k]!), id]);
    await queue(table, id, at);
  }

  const ops = (wrap: <T>(fn: () => Promise<T>) => Promise<T>): Tx => ({
    async insert(table, values) {
      await check(table, values, false);
      const at = now();
      const id = newId(at);
      const all: Row = { ...values, id, updated_at: at, deleted: 0, seq: null };
      const keys = Object.keys(all);
      await wrap(async () => {
        await db.run(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, keys.map((k) => all[k]!));
        await queue(table, id, at);
      });
      return id;
    },

    async update(table, id, patch) {
      if (Object.keys(patch).length === 0) throw new Error('empty patch');
      await check(table, patch, false);
      await wrap(() => touch(table, id, patch));
    },

    async remove(table, id) {
      await cols(table);
      await wrap(async () => {
        const [row] = await db.all<{ deleted: number }>(`SELECT deleted FROM ${table} WHERE id = ?`, [id]);
        if (!row) throw new Error(`${table} ${id} not found`);
        if (row.deleted) return; // already a tombstone; nothing new to push
        await touch(table, id, { deleted: 1 });
      });
    },
  });

  const inTx = ops((fn) => fn());
  const top = ops((fn) => db.transaction(fn));
  const wrote = () => {
    try {
      opts.onWrite?.();
    } catch {
      // a failing listener must never fail a save
    }
  };
  return {
    insert: async (table, values) => {
      const id = await top.insert(table, values);
      wrote();
      return id;
    },
    update: async (table, id, patch) => {
      await top.update(table, id, patch);
      wrote();
    },
    remove: async (table, id) => {
      await top.remove(table, id);
      wrote();
    },
    batch: async (fn) => {
      const out = await db.transaction(() => fn(inTx));
      wrote();
      return out;
    },
  };
}
