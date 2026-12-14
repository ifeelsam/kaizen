import { SYNCED_TABLES } from '../db/migrations';
import type { Db } from '../db/types';

type Row = Record<string, string | number | null>;

export interface Export {
  app: 'kaizen';
  exportedAt: string;
  /** The database version, so a later import knows what the columns mean. */
  schemaVersion: number;
  tables: Record<string, Row[]>;
}

/**
 * Everything you entered or that was read for you, as plain data: every synced table, live rows only. The bundled
 * exercise and food catalogs, the sync outbox and phone-only bookkeeping are left out, and so are the `seq` and `deleted` columns.
 */
export async function exportAll(db: Db, now: number): Promise<Export> {
  const [{ user_version }] = await db.all<{ user_version: number }>('PRAGMA user_version');
  const tables: Record<string, Row[]> = {};
  for (const table of SYNCED_TABLES) {
    const cols = (await db.all<{ name: string }>(`PRAGMA table_info(${table})`)).map((c) => c.name).filter((c) => c !== 'seq' && c !== 'deleted');
    tables[table] = await db.all<Row>(`SELECT ${cols.join(', ')} FROM ${table} WHERE deleted = 0 ORDER BY rowid`);
  }
  return { app: 'kaizen', exportedAt: new Date(now).toISOString(), schemaVersion: user_version, tables };
}
