// Typed meals: "2 rotis, dal makhani, half bowl rice" becomes foods with amounts you can check and add.
// Nothing here invents nutrition: it splits the words, finds the foods in the list on this phone, and works out weights from
// each food's own portions. Whatever it cannot place is flagged for the person to fix. It works with no signal.

import type { Db } from '../db/types';
import { searchFoods, type FoodRef } from './db';
import { defaultPortion } from './portions';

export interface Phrase {
  /** The piece of text this came from, as typed. */
  text: string;
  qty: number;
  /** A unit the person said (katori, bowl, g...), or null when they gave only a number or nothing. */
  unit: string | null;
  /** What is left once the amount and unit are taken out: the food's name. */
  name: string;
}

const WORD_NUMBERS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, half: 0.5, quarter: 0.25, couple: 2 };

const UNIT_ALIASES: Record<string, string> = {
  katori: 'katori', katoris: 'katori', bowl: 'bowl', bowls: 'bowl', glass: 'glass', glasses: 'glass', cup: 'cup', cups: 'cup',
  plate: 'plate', plates: 'plate', tbsp: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp', tsp: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp',
  scoop: 'scoop', scoops: 'scoop', handful: 'handful', handfuls: 'handful', slice: 'slice', slices: 'slice', piece: 'piece', pieces: 'piece',
  serving: 'serving', servings: 'serving', portion: 'portion', portions: 'portion',
  g: 'g', gm: 'g', gms: 'g', gram: 'g', grams: 'g',
};
const KG = new Set(['kg', 'kgs', 'kilo', 'kilos', 'kilogram', 'kilograms']);

const num = (s: string) => Number(s);

/** "1½" -> "1.5", "½" -> "0.5", "1 1/2" -> "1.5", "1/2" -> "0.5", "one and a half" -> "1.5". */
function normalise(text: string): string {
  let t = text.toLowerCase();
  t = t.replace(/(\d)\s*½/g, (_, d) => `${d}.5`).replace(/½/g, '0.5').replace(/¼/g, '0.25').replace(/¾/g, '0.75');
  t = t.replace(/(\d+)\s+(\d+)\/(\d+)/g, (_, w, n, d) => String(num(w) + num(n) / num(d)));
  t = t.replace(/(\d+)\/(\d+)/g, (_, n, d) => String(num(n) / num(d)));
  t = t.replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s+and\s+a\s+half\b/g, (_, w) => String((WORD_NUMBERS[w] ?? num(w)) + 0.5));
  t = t.replace(/^\s*(?:i\s+)?(?:had|ate|eaten|having|just had)\s+/, '');
  return t;
}

/** Splits typed text into pieces: commas, "and", "with", plus, ampersand, semicolons and new lines. */
function pieces(t: string): string[] {
  return t.split(/[,;\n+&]|\band\b|\bwith\b/).map((s) => s.trim()).filter(Boolean);
}

export function parsePhrases(text: string): Phrase[] {
  const out: Phrase[] = [];
  for (const raw of pieces(normalise(text))) {
    let rest = raw;
    let qty = 1;
    let unit: string | null = null;

    // "200g chicken", "1 kg rice": a number glued to or followed by a weight.
    const metric = rest.match(/^(\d+(?:\.\d+)?)\s*([a-z]+)\b\s*(?:of\s+)?(.*)$/);
    if (metric && (UNIT_ALIASES[metric[2]!] === 'g' || KG.has(metric[2]!)) && metric[3]) {
      qty = num(metric[1]!) * (KG.has(metric[2]!) ? 1000 : 1);
      unit = 'g';
      rest = metric[3]!;
    } else {
      // An amount: a number (optionally "2x"), or a number word. A number stuck to letters ("7up") is part of a name.
      const n = rest.match(/^(\d+(?:\.\d+)?)\s*x?(?=\s|$)\s*(.*)$/) ?? undefined;
      const w = rest.match(/^(a\s+)?(half|quarter|couple|one|two|three|four|five|six|seven|eight|nine|ten|an?)\b\s*(?:of\s+)?(.*)$/);
      if (n) {
        qty = num(n[1]!);
        rest = n[2]!;
      } else if (w) {
        qty = WORD_NUMBERS[w[2]!]!;
        rest = w[3]!.replace(/^a\s+/, '');
      }
      const u = rest.match(/^([a-z]+)\s*(?:of\s+)?(.*)$/);
      if (u && UNIT_ALIASES[u[1]!] && u[2]) {
        unit = UNIT_ALIASES[u[1]!]!;
        rest = u[2]!;
      }
    }
    const name = rest.replace(/^(?:the|some)\s+/, '').trim();
    if (name) out.push({ text: raw, qty, unit, name });
  }
  return out;
}

export interface MealItem {
  phrase: string;
  /** The food it was matched to, or null when nothing in the list fits (the person picks or makes one). */
  food: FoodRef | null;
  qty: number;
  /** The unit to show: a portion of that food, or grams. */
  unit: string;
  /** Weight of one unit, so grams = qty x unitGrams. */
  unitGrams: number;
  grams: number;
  /** True when the unit said did not fit the food, so its usual portion was used: worth a second look. */
  check: boolean;
}

const singular = (name: string) => name.replace(/ies\b/, 'y').replace(/(ch|sh|ss|x)es\b/, '$1').replace(/([^s])s\b/, '$1');

// The food list is "cooked or ready to eat unless the name says raw or dry", so "rice" means cooked rice, not the raw grain.
const UNCOOKED = /\b(raw|dry|uncooked)\b/i;
// Plain "rice" or "roti" means the everyday one, not a variation (brown rice, roti with ghee) unless the person said so.
const VARIANT = /\b(brown|whole|jeera|lemon|curd|fried|sweet|masala|ghee|butter)\b/i;

async function best(db: Db, name: string): Promise<FoodRef | null> {
  const found = await searchFoods(db, name, 10);
  // "Chicken, poultry, breast, raw" is the food chicken; "Chicken soup" is another dish: the food itself comes first.
  const q = name.toLowerCase();
  const isTheFood = (f: FoodRef) => f.name.toLowerCase() === q || (f.name.toLowerCase().startsWith(q) && /^[,(]/.test(f.name.slice(q.length)));
  const cost = (f: FoodRef) => (isTheFood(f) ? 0 : 4) + (UNCOOKED.test(f.name) && !UNCOOKED.test(name) ? 2 : 0) + (VARIANT.test(f.name) && !VARIANT.test(name) ? 1 : 0);
  // Cheapest first; among equals the search's own ranking decides (Array.sort is stable).
  return [...found].sort((a, b) => cost(a) - cost(b))[0] ?? null;
}

async function find(db: Db, name: string): Promise<FoodRef | null> {
  const exact = await best(db, name);
  if (exact) return exact;
  const one = singular(name);
  return one !== name ? best(db, one) : null;
}

/** Works out what a typed meal contains. Foods come from this phone's list; weights from the foods' own portions. */
export async function resolveMealText(db: Db, text: string): Promise<MealItem[]> {
  const items: MealItem[] = [];
  for (const p of parsePhrases(text)) {
    const food = await find(db, p.name);
    if (!food) {
      items.push({ phrase: p.name, food: null, qty: p.qty, unit: p.unit ?? 'g', unitGrams: 1, grams: 0, check: true });
      continue;
    }
    const usual = defaultPortion(food);
    let unit = usual.unit;
    let unitGrams = usual.grams;
    let qty = p.qty;
    let check = false;
    if (p.unit === 'g') {
      unit = 'g';
      unitGrams = 1;
    } else if (p.unit) {
      const own = food.portions.find((x) => x.unit === p.unit);
      if (own) {
        unit = own.unit;
        unitGrams = own.grams;
      } else {
        check = true; // said "tbsp" but this food has no tbsp: use its usual portion and ask for a look
      }
    } else if (usual.unit === 'g') {
      qty = p.qty * usual.qty; // a food with no portions: one of it is 100 g
    }
    items.push({ phrase: p.name, food, qty, unit, unitGrams, grams: qty * unitGrams, check });
  }
  return items;
}
