import type { SyncRecord } from '@fitness/api';
import { MIGRATIONS, SYNCED_TABLES } from '../db/migrations';
import type { Db } from '../db/types';
import { applyRecords } from '../sync/apply';

export interface ImportResult {
  /** Rows in the file that belong to a table this app has. Some may have lost to newer local edits. */
  rows: number;
}

const bad = () => new Error('This is not a Kaizen export. Pick the .json file that Export everything made.');

/**
 * Puts a Kaizen export (see export.ts) back, merging by row id with the same last-write-wins rule as sync: a row you
 * changed or deleted here after the export stays as it is, and importing the same file twice changes nothing. What came
 * in is queued for the server. All of it lands or none of it does.
 */
export async function importKaizen(db: Db, text: string, now: number): Promise<ImportResult> {
  let file: { app?: unknown; schemaVersion?: unknown; tables?: unknown };
  try {
    file = JSON.parse(text);
  } catch {
    throw bad();
  }
  if (!file || file.app !== 'kaizen' || typeof file.schemaVersion !== 'number' || typeof file.tables !== 'object' || file.tables === null) throw bad();
  if (file.schemaVersion > MIGRATIONS.length) throw new Error('This export is from a newer version of Kaizen. Update the app first.');

  const tables = file.tables as Record<string, Record<string, unknown>[]>;
  const records: SyncRecord[] = [];
  for (const table of SYNCED_TABLES) {
    // parents first (SYNCED_TABLES is in that order), so a set never arrives before its session
    for (const row of tables[table] ?? []) {
      const { id, updated_at, ...data } = row;
      if (typeof id !== 'string' || typeof updated_at !== 'number') throw bad();
      records.push({ table, id, updated_at, deleted: false, data } as SyncRecord);
    }
  }

  await db.exec('PRAGMA foreign_keys = OFF');
  try {
    await db.transaction(async () => {
      await applyRecords(db, records, now);
      // applyRecords treats rows as the server's own and clears their outbox entry; these came from a file, so push them.
      for (const r of records) {
        const [row] = await db.all<{ updated_at: number }>(`SELECT updated_at FROM ${r.table} WHERE id = ? AND updated_at = ?`, [r.id, r.updated_at]);
        if (row) await db.run('INSERT INTO outbox (table_name, row_id, queued_at) VALUES (?, ?, ?) ON CONFLICT (table_name, row_id) DO UPDATE SET queued_at = excluded.queued_at', [r.table, r.id, now]);
      }
    });
  } finally {
    await db.exec('PRAGMA foreign_keys = ON');
  }
  return { rows: records.length };
}
