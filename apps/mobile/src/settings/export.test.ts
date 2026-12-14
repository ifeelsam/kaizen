import { catalogVersion, exercises, foods } from '@fitness/data';
import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../db/migrate';
import { MIGRATIONS, SYNCED_TABLES } from '../db/migrations';
import { seedCatalog } from '../db/seed';
import { createStore, type Store } from '../db/store';
import { memoryDb } from '../db/testDb';
import type { Db } from '../db/types';
import { logMeal } from '../food/db';
import { exportAll } from './export';

const NOW = Date.UTC(2026, 11, 14, 9);
let db: Db;
let store: Store;

beforeEach(async () => {
  db = memoryDb();
  await migrate(db);
  await seedCatalog(db, { version: catalogVersion, exercises, foods });
  store = createStore(db, { now: () => NOW });
});

describe('exportAll', () => {
  it('has every synced table, empty on a fresh database, with a header', async () => {
    const e = await exportAll(db, NOW);
    expect(e).toMatchObject({ app: 'kaizen', exportedAt: '2026-12-14T09:00:00.000Z', schemaVersion: MIGRATIONS.length });
    expect(Object.keys(e.tables)).toEqual([...SYNCED_TABLES]);
    expect(Object.values(e.tables).every((rows) => rows.length === 0)).toBe(true);
  });

  it('includes what you logged, with ids and times, but not the sync bookkeeping', async () => {
    const w = await store.insert('weigh_ins', { measured_at: NOW, weight_kg: 80.5 });
    await logMeal(store, { date: '2026-12-14', eatenAt: NOW, slot: 'lunch', items: [{ foodId: null, name: 'Roti', amount: 2, unit: 'roti', grams: 80, kcal: 237.6, protein: 7.8, carbs: 41.6, fat: 3 }] });
    const e = await exportAll(db, NOW);
    expect(e.tables.weigh_ins).toEqual([{ id: w, updated_at: NOW, measured_at: NOW, weight_kg: 80.5, source: 'manual' }]);
    expect(e.tables.meals).toHaveLength(1);
    expect(e.tables.meal_items![0]).toMatchObject({ name: 'Roti', kcal: 237.6 });
    for (const rows of Object.values(e.tables)) for (const r of rows) expect(Object.keys(r)).not.toEqual(expect.arrayContaining(['seq']));
    for (const rows of Object.values(e.tables)) for (const r of rows) expect(r).not.toHaveProperty('deleted');
  });

  it('leaves out deleted rows', async () => {
    const a = await store.insert('weigh_ins', { measured_at: NOW, weight_kg: 80 });
    await store.insert('weigh_ins', { measured_at: NOW + 1, weight_kg: 81 });
    await store.remove('weigh_ins', a);
    expect((await exportAll(db, NOW)).tables.weigh_ins!.map((r) => r.weight_kg)).toEqual([81]);
  });

  it('leaves out the bundled catalog and the phone-only tables', async () => {
    await store.insert('weigh_ins', { measured_at: NOW, weight_kg: 80 });
    await db.run("INSERT INTO local_state (key, value) VALUES ('hc_token_weight', 'x')");
    const text = JSON.stringify(await exportAll(db, NOW));
    for (const never of ['exercises', 'foods', 'outbox', 'health_links', 'local_state', 'hc_token_weight', 'catalog_meta']) expect(Object.keys(JSON.parse(text).tables)).not.toContain(never);
    expect(text).not.toContain('hc_token_weight');
  });

  it('is plain JSON that reads back the same, however many rows there are', async () => {
    for (let i = 0; i < 300; i++) await store.insert('weigh_ins', { measured_at: NOW + i, weight_kg: 80 + i / 100 });
    const e = await exportAll(db, NOW);
    expect(JSON.parse(JSON.stringify(e))).toEqual(e);
    expect(e.tables.weigh_ins).toHaveLength(300);
  });

  it('lists the rows of a table in the order they were written', async () => {
    await store.insert('weigh_ins', { measured_at: 3, weight_kg: 83 });
    await store.insert('weigh_ins', { measured_at: 1, weight_kg: 81 });
    expect((await exportAll(db, NOW)).tables.weigh_ins!.map((r) => r.weight_kg)).toEqual([83, 81]);
  });
});
