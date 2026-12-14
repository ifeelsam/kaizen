import { catalogVersion, exercises, foods, templates, moves } from '@fitness/data';
import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from './migrate';
import { seedCatalog, type Catalog } from './seed';
import { memoryDb } from './testDb';
import type { Db } from './types';

const real: Catalog = { version: catalogVersion, exercises, foods };
let db: Db;
const count = async (t: string) => (await db.all<{ n: number }>(`SELECT count(*) n FROM ${t}`))[0]!.n;

beforeEach(async () => {
  db = memoryDb();
  await migrate(db);
});

describe('seedCatalog', () => {
  it('loads every bundled exercise and food', async () => {
    expect(await seedCatalog(db, real)).toBe(true);
    expect(await count('exercises')).toBe(exercises.length);
    expect(await count('foods')).toBe(foods.length);
  });

  it('round-trips the JSON columns and numbers', async () => {
    await seedCatalog(db, real);
    const [row] = await db.all<{ portions: string; kcal_100g: number }>("SELECT * FROM foods WHERE name = 'Roti, plain'");
    expect(JSON.parse(row!.portions)).toEqual([{ unit: 'roti', grams: 40 }]);
    expect(row!.kcal_100g).toBe(297);
    const [ex] = await db.all<{ primary_muscles: string; images: string }>("SELECT * FROM exercises WHERE id = 'Barbell_Squat'");
    expect(JSON.parse(ex!.primary_muscles)).toEqual(['quadriceps']);
    expect(JSON.parse(ex!.images).length).toBeGreaterThan(0);
  });

  it('does nothing when the version is unchanged', async () => {
    await seedCatalog(db, real);
    await db.run("DELETE FROM foods WHERE name = 'Dal tadka'");
    expect(await seedCatalog(db, real)).toBe(false);
    expect(await count('foods')).toBe(foods.length - 1);
  });

  it('replaces the catalog, not appends, when the version changes', async () => {
    await seedCatalog(db, real);
    const small: Catalog = { version: 'next', exercises: exercises.slice(0, 3), foods: foods.slice(0, 2) };
    expect(await seedCatalog(db, small)).toBe(true);
    expect(await count('exercises')).toBe(3);
    expect(await count('foods')).toBe(2);
  });

  it('keeps the old catalog if loading the new one fails', async () => {
    await seedCatalog(db, real);
    const dup = { ...foods[0]! };
    await expect(seedCatalog(db, { version: 'bad', exercises, foods: [dup, dup] })).rejects.toThrow();
    expect(await count('exercises')).toBe(exercises.length);
    expect(await count('foods')).toBe(foods.length);
    expect(await seedCatalog(db, real)).toBe(false); // version still the old one
  });

  it('does not touch the user logs or the outbox', async () => {
    await db.run("INSERT INTO weigh_ins (id, updated_at, measured_at, weight_kg) VALUES ('w', 1, 1, 80)");
    await seedCatalog(db, real);
    expect(await count('weigh_ins')).toBe(1);
    expect(await count('outbox')).toBe(0);
  });

  it('knows every exercise the templates use', async () => {
    await seedCatalog(db, real);
    const ids = Object.values(moves).flatMap((m) => [m.gym, m.dumbbells, m.bodyweight]).filter((x): x is string => x !== null);
    for (const id of ids) {
      expect(await db.all('SELECT 1 FROM exercises WHERE id = ?', [id]), id).toHaveLength(1);
    }
    expect(templates.length).toBeGreaterThan(0);
  });
});
