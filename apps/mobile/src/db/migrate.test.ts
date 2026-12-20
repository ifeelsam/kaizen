import { describe, expect, it } from 'vitest';
import { migrate } from './migrate';
import { MIGRATIONS, SYNCED_TABLES } from './migrations';
import { memoryDb } from './testDb';
import type { Db } from './types';

const version = async (db: Db) => (await db.all<{ user_version: number }>('PRAGMA user_version'))[0]!.user_version;
const cols = async (db: Db, t: string) => (await db.all<{ name: string }>(`PRAGMA table_info(${t})`)).map((c) => c.name);

describe('migrate', () => {
  it('brings a fresh database to the latest version', async () => {
    const db = memoryDb();
    await migrate(db);
    expect(await version(db)).toBe(MIGRATIONS.length);
  });

  it('is safe to run twice', async () => {
    const db = memoryDb();
    await migrate(db);
    await migrate(db);
    expect(await version(db)).toBe(MIGRATIONS.length);
  });

  it('only runs migrations newer than the stored version', async () => {
    const db = memoryDb();
    await migrate(db, MIGRATIONS.slice(0, 1));
    await db.exec('CREATE TABLE marker (x)');
    await migrate(db, [...MIGRATIONS.slice(0, 1), { version: 2, sql: 'CREATE TABLE added_in_2 (x)' }]);
    expect(await version(db)).toBe(2);
    expect(await cols(db, 'added_in_2')).toEqual(['x']);
  });

  it('rolls back a failing migration and keeps the old version', async () => {
    const db = memoryDb();
    await migrate(db, MIGRATIONS);
    const bad = { version: MIGRATIONS.length + 1, sql: 'CREATE TABLE ok_table (x); CREATE TABLE ok_table (x);' };
    await expect(migrate(db, [...MIGRATIONS, bad])).rejects.toThrow();
    expect(await version(db)).toBe(MIGRATIONS.length);
    expect(await cols(db, 'ok_table')).toEqual([]);
  });

  it('refuses a database newer than the app', async () => {
    const db = memoryDb();
    await db.exec(`PRAGMA user_version = ${MIGRATIONS.length + 5}`);
    await expect(migrate(db)).rejects.toThrow(/newer/);
  });

  it('gives every synced table id, updated_at, deleted and a nullable seq', async () => {
    const db = memoryDb();
    await migrate(db);
    for (const t of SYNCED_TABLES) {
      const info = await db.all<{ name: string; notnull: number; pk: number }>(`PRAGMA table_info(${t})`);
      const by = Object.fromEntries(info.map((c) => [c.name, c]));
      expect(by.id?.pk, `${t}.id`).toBe(1);
      expect(by.updated_at?.notnull, `${t}.updated_at`).toBe(1);
      expect(by.deleted?.notnull, `${t}.deleted`).toBe(1);
      expect(by.seq, `${t}.seq`).toBeDefined();
      expect(by.seq?.notnull, `${t}.seq nullable`).toBe(0);
    }
  });

  it('has an outbox table keyed by table and row', async () => {
    const db = memoryDb();
    await migrate(db);
    expect(await cols(db, 'outbox')).toEqual(['table_name', 'row_id', 'queued_at']);
  });

  it('pulls everything again when measurements arrive, in case an older version skipped some', async () => {
    const db = memoryDb();
    await migrate(db, MIGRATIONS.slice(0, 8));
    await db.run("INSERT INTO local_state (key, value) VALUES ('sync_cursor', '42'), ('other', 'kept')");
    await migrate(db);
    expect(await db.all('SELECT key FROM local_state')).toEqual([{ key: 'other' }]);
    expect(await cols(db, 'measurements')).toEqual(['id', 'updated_at', 'deleted', 'seq', 'measured_at', 'kind', 'value_cm']);
  });
});
