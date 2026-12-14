import type { Food } from '@fitness/data';
import type { Nutrition } from '@fitness/stats';

export type Slot = 'breakfast' | 'lunch' | 'snack' | 'dinner';

const round1 = (n: number) => Math.round(n * 10) / 10;

/** What `grams` of a food gives, to one decimal. */
export function scaleFood(f: Pick<Food, 'kcal100' | 'protein100' | 'carbs100' | 'fat100'>, grams: number): Nutrition {
  const k = grams / 100;
  return { kcal: round1(f.kcal100 * k), protein: round1(f.protein100 * k), carbs: round1(f.carbs100 * k), fat: round1(f.fat100 * k) };
}

const VESSELS = new Set(['katori', 'bowl', 'glass', 'cup', 'plate', 'handful', 'tbsp', 'tsp', 'scoop', 'portion', 'packet', 'pack']);

/** How much one tap of + or - changes the amount: grams by 10, vessels by half, counted things by one. */
export function portionStep(unit: string): number {
  if (unit === 'g') return 10;
  return VESSELS.has(unit) ? 0.5 : 1;
}

/** 1.5 -> "1½", 0.5 -> "½", 120 -> "120". */
export function fmtQty(q: number): string {
  const whole = Math.floor(q);
  const half = q - whole === 0.5;
  if (!half) return String(Number(q.toFixed(1)));
  return whole === 0 ? '½' : `${whole}½`;
}

const plural = (unit: string) => (unit === 'g' ? unit : /(s|sh|ch|x)$/.test(unit) ? `${unit}es` : `${unit}s`);

export const portionLabel = (qty: number, unit: string) => `${fmtQty(qty)} ${qty > 1 ? plural(unit) : unit}`;

/** One of the food's first listed portion, or 100 g if it has none. `grams` is the weight of one unit. */
export function defaultPortion(f: Pick<Food, 'portions'>): { unit: string; grams: number; qty: number } {
  const p = f.portions[0];
  return p ? { unit: p.unit, grams: p.grams, qty: 1 } : { unit: 'g', grams: 1, qty: 100 };
}

export function defaultSlot(hour: number): Slot {
  if (hour < 4) return 'dinner';
  if (hour < 11) return 'breakfast';
  if (hour < 15) return 'lunch';
  if (hour < 18) return 'snack';
  return 'dinner';
}

/** Foods that contain every typed word, best first: exact, then starts with, then a word starts with, then contains. */
export function rankFoods<F extends { name: string }>(query: string, foods: F[], limit = 30): F[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const q = words.join(' ');
  const scored: [number, F][] = [];
  for (const f of foods) {
    const name = f.name.toLowerCase();
    if (!words.every((w) => name.includes(w))) continue;
    const score = name === q ? 0 : name.startsWith(q) ? 1 : words.every((w) => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(name)) ? 2 : 3;
    scored.push([score, f]);
  }
  return scored.sort((a, b) => a[0] - b[0] || a[1].name.length - b[1].name.length || a[1].name.localeCompare(b[1].name)).slice(0, limit).map((s) => s[1]);
}
