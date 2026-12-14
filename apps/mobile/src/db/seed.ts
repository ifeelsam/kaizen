import type { Exercise, Food } from '@fitness/data';
import type { Db, Value } from './types';

export interface Catalog {
  version: string;
  exercises: Exercise[];
  foods: Food[];
}

const CHUNK = 40; // rows per INSERT: one bridge call per chunk instead of per row

async function insertAll(db: Db, table: string, cols: string[], rows: Value[][]) {
  const one = `(${cols.map(() => '?').join(', ')})`;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const part = rows.slice(i, i + CHUNK);
    await db.run(`INSERT INTO ${table} (${cols.join(', ')}) VALUES ${part.map(() => one).join(', ')}`, part.flat());
  }
}

/** Replaces the exercise and food tables with the bundled data when its version changed. Returns whether it loaded. */
export async function seedCatalog(db: Db, catalog: Catalog): Promise<boolean> {
  const [have] = await db.all<{ value: string }>("SELECT value FROM catalog_meta WHERE key = 'catalog_version'");
  if (have?.value === catalog.version) return false;
  await db.transaction(async () => {
    await db.run('DELETE FROM exercises');
    await db.run('DELETE FROM foods');
    await insertAll(
      db,
      'exercises',
      ['id', 'name', 'equipment', 'level', 'mechanic', 'force', 'category', 'primary_muscles', 'secondary_muscles', 'instructions', 'images'],
      catalog.exercises.map((e) => [e.id, e.name, e.equipment, e.level, e.mechanic, e.force, e.category, JSON.stringify(e.primary), JSON.stringify(e.secondary), JSON.stringify(e.instructions), JSON.stringify(e.images)]),
    );
    await insertAll(
      db,
      'foods',
      ['id', 'name', 'category', 'kcal_100g', 'protein_100g', 'carbs_100g', 'fat_100g', 'portions'],
      catalog.foods.map((f) => [f.id, f.name, f.category, f.kcal100, f.protein100, f.carbs100, f.fat100, JSON.stringify(f.portions)]),
    );
    await db.run("INSERT INTO catalog_meta (key, value) VALUES ('catalog_version', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", [catalog.version]);
  });
  return true;
}
