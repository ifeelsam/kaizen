import { catalogVersion, exercises, foods } from '@fitness/data';
import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../db/migrate';
import { MIGRATIONS, SYNCED_TABLES } from '../db/migrations';
import { seedCatalog } from '../db/seed';
import { createStore, type Store } from '../db/store';
import { memoryDb } from '../db/testDb';
import type { Db } from '../db/types';
import { logMeal } from '../food/db';
import { eraseAllData } from './erase';

const NOW = Date.UTC(2026, 11, 14, 9);
let db: Db;
let store: Store;
beforeEach(async () => {
  db = memoryDb();
  await migrate(db);
  await seedCatalog(db, { version: catalogVersion, exercises, foods });
  store = createStore(db, { now: () => NOW });
});

const count = async (t: string) => (await db.all<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t}`))[0]!.n;

describe('eraseAllData', () => {
  it('leaves no row in any table of yours, deleted ones included, and nothing waiting to be sent', async () => {
    await store.insert('profile', { sex: 'male', goal: 'maintain' });
    const w = await store.insert('weigh_ins', { measured_at: NOW, weight_kg: 80 });
    await store.remove('weigh_ins', w);
    const s = await store.insert('sessions', { date: '2026-12-14', name: 'Push', started_at: NOW, status: 'done' });
    await store.insert('sets', { session_id: s, exercise_id: exercises[0]!.id, position: 0, set_index: 0, weight_kg: 50, reps: 5, done_at: NOW });
    await logMeal(store, { date: '2026-12-14', eatenAt: NOW, slot: 'lunch', items: [{ foodId: null, name: 'Roti', amount: 2, unit: 'roti', grams: 80, kcal: 237.6, protein: 7.8, carbs: 41.6, fat: 3 }] });
    await db.run("INSERT INTO local_state (key, value) VALUES ('hc_token_weight', 'x'), ('sync_cursor', '9')");
    await db.run("INSERT INTO health_links (local_table, local_id, hc_id, version) VALUES ('weigh_ins', 'a', 'b', 1)");

    await eraseAllData(db);

    for (const t of [...SYNCED_TABLES, 'outbox', 'local_state', 'health_links']) expect(await count(t), t).toBe(0);
  });

  it('keeps the bundled exercise and food lists, and the database version', async () => {
    await eraseAllData(db);
    expect(await count('exercises')).toBe(exercises.length);
    expect(await count('foods')).toBe(foods.length);
    expect(await db.all('PRAGMA user_version')).toEqual([{ user_version: MIGRATIONS.length }]);
  });

  it('leaves a database you can start over in', async () => {
    await store.insert('profile', { sex: 'male' });
    await eraseAllData(db);
    await store.insert('profile', { sex: 'female' });
    expect(await count('profile')).toBe(1);
    expect(await db.all('PRAGMA foreign_keys')).toEqual([{ foreign_keys: 1 }]);
  });

  it('is all or nothing', async () => {
    await store.insert('weigh_ins', { measured_at: NOW, weight_kg: 80 });
    await db.run('DROP TABLE health_links'); // a table the eraser expects goes missing part way through
    await expect(eraseAllData(db)).rejects.toThrow();
    expect(await count('weigh_ins')).toBe(1);
  });
});
