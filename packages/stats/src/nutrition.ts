// Adding up what was eaten, and how full a ring is. Pure.

export interface Nutrition {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export const addNutrition = (a: Nutrition, b: Nutrition): Nutrition => ({ kcal: a.kcal + b.kcal, protein: a.protein + b.protein, carbs: a.carbs + b.carbs, fat: a.fat + b.fat });

/** Sums to one decimal so a long meal never shows 0.30000000000000004. */
export function sumNutrition(items: Nutrition[]): Nutrition {
  const t = items.reduce(addNutrition, { kcal: 0, protein: 0, carbs: 0, fat: 0 });
  return { kcal: round1(t.kcal), protein: round1(t.protein), carbs: round1(t.carbs), fat: round1(t.fat) };
}

/** How full a ring is, 0 to 1. A missing or zero target gives an empty ring. */
export function ringFraction(value: number, target: number | null): number {
  if (!target || target <= 0 || value <= 0) return 0;
  return Math.min(1, value / target);
}
