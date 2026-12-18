import { catalogVersion, exercises, foods } from '@fitness/data';
import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../db/migrate';
import { seedCatalog } from '../db/seed';
import { createStore, type Store } from '../db/store';
import { memoryDb } from '../db/testDb';
import type { Db } from '../db/types';
import { logMeal } from '../food/db';
import { exportAll } from './export';
import { importKaizen } from './import';

const NOW = Date.UTC(2026, 11, 14, 9);

async function phone(now = NOW) {
  const db = memoryDb();
  await migrate(db);
  await seedCatalog(db, { version: catalogVersion, exercises, foods });
  return { db, store: createStore(db, { now: () => now }) };
}
let a: { db: Db; store: Store };
let b: { db: Db; store: Store };
beforeEach(async () => {
  a = await phone();
  b = await phone(NOW + 1000);
});

const text = async (p: { db: Db }) => JSON.stringify(await exportAll(p.db, NOW));
const weights = async (db: Db) => (await db.all<{ weight_kg: number }>('SELECT weight_kg FROM weigh_ins WHERE deleted = 0 ORDER BY measured_at')).map((r) => r.weight_kg);

describe('importKaizen', () => {
  it('brings an export into an empty phone, children after parents', async () => {
    await a.store.insert('weigh_ins', { measured_at: NOW, weight_kg: 80 });
    await logMeal(a.store, { date: '2026-12-14', eatenAt: NOW, slot: 'lunch', items: [{ foodId: null, name: 'Roti', amount: 2, unit: 'roti', grams: 80, kcal: 237.6, protein: 7.8, carbs: 41.6, fat: 3 }] });
    const r = await importKaizen(b.db, await text(a), NOW);
    expect(r.rows).toBe(3);
    expect(await weights(b.db)).toEqual([80]);
    expect(await b.db.all('SELECT name FROM meal_items')).toEqual([{ name: 'Roti' }]);
  });

  it('queues what it brought so the server gets it', async () => {
    await a.store.insert('weigh_ins', { measured_at: NOW, weight_kg: 80 });
    await importKaizen(b.db, await text(a), NOW);
    expect(await b.db.all('SELECT table_name FROM outbox')).toEqual([{ table_name: 'weigh_ins' }]);
  });

  it('twice is the same as once', async () => {
    await a.store.insert('weigh_ins', { measured_at: NOW, weight_kg: 80 });
    const t = await text(a);
    await importKaizen(b.db, t, NOW);
    await importKaizen(b.db, t, NOW);
    expect(await weights(b.db)).toEqual([80]);
  });

  it('keeps what you changed here after the export was made', async () => {
    const id = await a.store.insert('weigh_ins', { measured_at: NOW, weight_kg: 80 });
    const t = await text(a);
    await importKaizen(b.db, t, NOW);
    await b.store.update('weigh_ins', id, { weight_kg: 79 }); // edited later on this phone
    await importKaizen(b.db, t, NOW);
    expect(await weights(b.db)).toEqual([79]);
  });

  it('does not bring back something you deleted here', async () => {
    const id = await a.store.insert('weigh_ins', { measured_at: NOW, weight_kg: 80 });
    const t = await text(a);
    await importKaizen(b.db, t, NOW);
    await b.store.remove('weigh_ins', id);
    await importKaizen(b.db, t, NOW);
    expect(await weights(b.db)).toEqual([]);
  });

  it('refuses a file that is not a Kaizen export, and changes nothing', async () => {
    for (const bad of ['', 'not json', '{}', '[]', JSON.stringify({ app: 'other', schemaVersion: 1, tables: {} }), JSON.stringify({ app: 'kaizen', tables: {} })]) {
      await expect(importKaizen(b.db, bad, NOW)).rejects.toThrow(/Kaizen export/);
    }
    expect(await weights(b.db)).toEqual([]);
  });

  it('refuses an export from a newer app', async () => {
    const e = JSON.parse(await text(a));
    e.schemaVersion += 1;
    await expect(importKaizen(b.db, JSON.stringify(e), NOW)).rejects.toThrow(/newer/);
  });

  it('ignores a table it does not know and leaves foreign key checking on', async () => {
    const e = JSON.parse(await text(a));
    e.tables.mystery = [{ id: 'x', updated_at: 1 }];
    await expect(importKaizen(b.db, JSON.stringify(e), NOW)).resolves.toMatchObject({ rows: 0 });
    expect(await b.db.all('PRAGMA foreign_keys')).toEqual([{ foreign_keys: 1 }]);
  });

  it('rolls back all of it when one row is bad', async () => {
    await a.store.insert('weigh_ins', { measured_at: NOW, weight_kg: 80 });
    const e = JSON.parse(await text(a));
    e.tables.weigh_ins.push({ id: 'w2', updated_at: NOW, measured_at: null, weight_kg: null }); // NOT NULL
    await expect(importKaizen(b.db, JSON.stringify(e), NOW)).rejects.toThrow();
    expect(await weights(b.db)).toEqual([]);
    expect(await b.db.all('PRAGMA foreign_keys')).toEqual([{ foreign_keys: 1 }]);
  });
});
