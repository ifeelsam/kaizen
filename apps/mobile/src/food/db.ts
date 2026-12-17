import type { Food, Portion } from '@fitness/data';
import { sumNutrition, type Nutrition } from '@fitness/stats';
import type { Store } from '../db/store';
import type { Db } from '../db/types';
import { rankFoods, type Slot } from './portions';

/** A food you can log: from the bundled catalog, or one you made. */
export interface FoodRef extends Food {
  source: 'catalog' | 'custom';
  favourite: boolean;
}

interface FoodRow {
  id: string;
  name: string;
  category?: string;
  kcal_100g: number;
  protein_100g: number;
  carbs_100g: number;
  fat_100g: number;
  portions: string;
}

const toFood = (r: FoodRow, source: FoodRef['source'], favs: Set<string>): FoodRef => ({
  id: r.id,
  name: r.name,
  category: r.category ?? 'custom',
  kcal100: r.kcal_100g,
  protein100: r.protein_100g,
  carbs100: r.carbs_100g,
  fat100: r.fat_100g,
  portions: JSON.parse(r.portions) as Portion[],
  source,
  favourite: favs.has(r.id),
});

const COLS = 'id, name, kcal_100g, protein_100g, carbs_100g, fat_100g, portions';
const marks = (n: number) => Array(n).fill('?').join(', ');

async function favouriteIds(db: Db): Promise<Set<string>> {
  return new Set((await db.all<{ food_id: string }>('SELECT food_id FROM food_favourites WHERE deleted = 0')).map((r) => r.food_id));
}

async function foodsByIds(db: Db, ids: string[], favs: Set<string>): Promise<Map<string, FoodRef>> {
  const out = new Map<string, FoodRef>();
  if (ids.length === 0) return out;
  for (const r of await db.all<FoodRow>(`SELECT ${COLS}, category FROM foods WHERE id IN (${marks(ids.length)})`, ids)) out.set(r.id, toFood(r, 'catalog', favs));
  for (const r of await db.all<FoodRow>(`SELECT ${COLS} FROM custom_foods WHERE deleted = 0 AND id IN (${marks(ids.length)})`, ids)) out.set(r.id, toFood(r, 'custom', favs));
  return out;
}

/** One food by id, from the catalog or your own. Undefined if it does not exist or was deleted. */
export async function loadFood(db: Db, id: string): Promise<FoodRef | undefined> {
  return (await foodsByIds(db, [id], await favouriteIds(db))).get(id);
}

/** Foods whose name has every typed word, best match first. Works offline: the catalog is in the local database. */
export async function searchFoods(db: Db, query: string, limit = 30): Promise<FoodRef[]> {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const where = words.map(() => "name LIKE ? ESCAPE '\\'").join(' AND ');
  const args = words.map((w) => `%${w.replace(/[\\%_]/g, '\\$&')}%`);
  const favs = await favouriteIds(db);
  const custom = (await db.all<FoodRow>(`SELECT ${COLS} FROM custom_foods WHERE deleted = 0 AND ${where} LIMIT 200`, args)).map((r) => toFood(r, 'custom', favs));
  const catalog = (await db.all<FoodRow>(`SELECT ${COLS}, category FROM foods WHERE ${where} LIMIT 200`, args)).map((r) => toFood(r, 'catalog', favs));
  return rankFoods(query, [...custom, ...catalog], limit);
}

export async function loadFavourites(db: Db): Promise<FoodRef[]> {
  const favs = await favouriteIds(db);
  const found = await foodsByIds(db, [...favs], favs);
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Foods from your meals, most recently eaten first, once each. */
export async function loadRecent(db: Db, limit = 12): Promise<FoodRef[]> {
  if (limit <= 0) return [];
  const rows = await db.all<{ food_id: string }>(
    `SELECT i.food_id FROM meal_items i JOIN meals m ON m.id = i.meal_id AND m.deleted = 0
      WHERE i.deleted = 0 AND i.food_id IS NOT NULL
      GROUP BY i.food_id ORDER BY MAX(m.eaten_at) DESC LIMIT ?`,
    [limit * 3], // some may be gone; resolve, then cut
  );
  const favs = await favouriteIds(db);
  const found = await foodsByIds(db, rows.map((r) => r.food_id), favs);
  return rows.map((r) => found.get(r.food_id)).filter((f): f is FoodRef => !!f).slice(0, limit);
}

/** Turns the favourite on or off. Returns the new state. */
export async function toggleFavourite(db: Db, store: Store, foodId: string): Promise<boolean> {
  const [row] = await db.all<{ id: string }>('SELECT id FROM food_favourites WHERE food_id = ? AND deleted = 0', [foodId]);
  if (row) {
    await store.remove('food_favourites', row.id);
    return false;
  }
  await store.insert('food_favourites', { food_id: foodId });
  return true;
}

export interface CustomFoodInput {
  name: string;
  /** The barcode of the pack this food stands for (8 to 14 digits), so a scan finds it later without the server. */
  barcode?: string | null;
  /** For a recipe: its ingredients as JSON, so it can be opened and changed later. */
  recipe?: string | null;
  kcal100: number;
  protein100: number;
  carbs100: number;
  fat100: number;
  portions: Portion[];
}

const ok = (n: number, max: number) => Number.isFinite(n) && n >= 0 && n <= max;

export async function createCustomFood(store: Store, f: CustomFoodInput): Promise<string> {
  const name = f.name.trim();
  if (!name || name.length > 80) throw new Error('give the food a name (up to 80 characters)');
  if (!ok(f.kcal100, 900)) throw new Error('calories per 100 g must be 0 to 900');
  if (!ok(f.protein100, 100)) throw new Error('protein per 100 g must be 0 to 100');
  if (!ok(f.carbs100, 100)) throw new Error('carbs per 100 g must be 0 to 100');
  if (!ok(f.fat100, 100)) throw new Error('fat per 100 g must be 0 to 100');
  if (f.protein100 + f.carbs100 + f.fat100 > 100) throw new Error('protein, carbs and fat cannot add up to more than 100 g in 100 g');
  const units = new Set<string>();
  for (const p of f.portions) {
    const unit = p.unit.trim();
    if (!unit || !(p.grams > 0) || p.grams > 5000 || units.has(unit.toLowerCase())) throw new Error('each portion needs a different name and a weight above 0 g');
    units.add(unit.toLowerCase());
  }
  const barcode = f.barcode ?? null;
  if (barcode !== null && !/^\d{8,14}$/.test(barcode)) throw new Error('a barcode is 8 to 14 digits');
  return store.insert('custom_foods', {
    name,
    barcode,
    recipe: f.recipe ?? null,
    kcal_100g: f.kcal100,
    protein_100g: f.protein100,
    carbs_100g: f.carbs100,
    fat_100g: f.fat100,
    portions: JSON.stringify(f.portions.map((p) => ({ unit: p.unit.trim(), grams: p.grams }))),
  });
}

/** The food of your own that was made for a barcode, newest first if there are several. Works with no signal. */
export async function findFoodByBarcode(db: Db, barcode: string): Promise<FoodRef | undefined> {
  const [row] = await db.all<{ id: string }>('SELECT id FROM custom_foods WHERE deleted = 0 AND barcode = ? ORDER BY updated_at DESC, id DESC LIMIT 1', [barcode]);
  return row ? loadFood(db, row.id) : undefined;
}

export interface MealItemInput {
  /** Catalog or custom food id; null for something typed by hand. */
  foodId: string | null;
  name: string;
  /** How many units, e.g. 2 for "2 rotis". */
  amount: number;
  unit: string;
  /** Total weight of the item. */
  grams: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

const SLOTS: Slot[] = ['breakfast', 'lunch', 'snack', 'dinner'];

/** Saves a meal and its items in one transaction. Each item keeps its own name and numbers, so the log stands alone. */
export async function logMeal(store: Store, m: { date: string; eatenAt: number; slot: Slot; items: MealItemInput[] }): Promise<string> {
  if (m.items.length === 0) throw new Error('a meal needs at least one item');
  if (!SLOTS.includes(m.slot)) throw new Error(`unknown meal slot ${m.slot}`);
  for (const i of m.items) {
    if (!i.name.trim()) throw new Error('an item needs a name');
    if (!(i.amount > 0) || !Number.isFinite(i.amount)) throw new Error('amount must be above 0');
    if (!ok(i.grams, 100_000) || !(i.grams > 0)) throw new Error('grams must be above 0');
    if (!ok(i.kcal, 100_000)) throw new Error('calories must be 0 or more');
    if (!ok(i.protein, 100_000) || !ok(i.carbs, 100_000) || !ok(i.fat, 100_000)) throw new Error('protein, carbs and fat must be 0 or more');
  }
  return store.batch(async (tx) => {
    const mealId = await tx.insert('meals', { date: m.date, eaten_at: m.eatenAt, slot: m.slot });
    for (const [position, i] of m.items.entries()) {
      await tx.insert('meal_items', { meal_id: mealId, position, food_id: i.foodId, name: i.name, amount: i.amount, unit: i.unit, grams: i.grams, kcal: i.kcal, protein_g: i.protein, carbs_g: i.carbs, fat_g: i.fat });
    }
    return mealId;
  });
}

/** Everything eaten on a day. */
export async function dayTotals(db: Db, date: string): Promise<Nutrition> {
  const [r] = await db.all<{ kcal: number | null; p: number | null; c: number | null; f: number | null }>(
    `SELECT SUM(i.kcal) kcal, SUM(i.protein_g) p, SUM(i.carbs_g) c, SUM(i.fat_g) f
       FROM meal_items i JOIN meals m ON m.id = i.meal_id AND m.deleted = 0
      WHERE i.deleted = 0 AND m.date = ?`,
    [date],
  );
  return sumNutrition([{ kcal: r?.kcal ?? 0, protein: r?.p ?? 0, carbs: r?.c ?? 0, fat: r?.f ?? 0 }]);
}

/** Daily targets from the profile. Steps fall back to 5,000 when never set. */
export async function loadTargets(db: Db): Promise<{ kcal: number | null; protein: number | null; steps: number }> {
  const [p] = await db.all<{ kcal_target: number | null; protein_g_target: number | null; steps_target: number | null }>('SELECT kcal_target, protein_g_target, steps_target FROM profile WHERE deleted = 0 LIMIT 1');
  return { kcal: p?.kcal_target ?? null, protein: p?.protein_g_target ?? null, steps: p?.steps_target ?? 5000 };
}
