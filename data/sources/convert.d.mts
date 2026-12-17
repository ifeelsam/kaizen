import type { Food } from '../types';

export function parseCsv(text: string): string[][];
export function ifctFoods(csvText: string): Food[];
export interface IndbRow {
  code: string;
  name: string;
  source?: string;
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  unit: string | null;
  serving_kcal: number | null;
  serving_carb: number | null;
  serving_protein: number | null;
  serving_fat: number | null;
}
export function indbFoods(rows: IndbRow[]): Food[];
export function mergeCatalog(...lists: Food[][]): Food[];
