import { localDate } from '@fitness/stats';
import type { Db } from '../db/types';
import type { Store } from '../db/store';
import { lbToKg } from '../units/convert';

type Cell = string | number | null;

/** Cells a spreadsheet would run as a formula get a leading quote, so a food named "=1+1" stays text. */
const cell = (c: Cell) => {
  let s = c === null ? '' : String(c);
  if (/^[=+@]|^-(?![\d.])/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (rows: Cell[][]) => rows.map((r) => r.map(cell).join(',') + '\r\n').join('');

/** Reads comma, semicolon or tab separated text, with quotes. Blank lines are dropped. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const first = src.split(/\r?\n/, 1)[0]!;
  const sep = [',', ';', '\t'].map((s) => [s, first.split(s).length] as const).sort((a, b) => b[1] - a[1])[0]![0];
  const rows: string[][] = [];
  let row: string[] = [];
  let c = '';
  let quoted = false;
  const endRow = () => {
    row.push(c);
    c = '';
    if (row.some((x) => x !== '')) rows.push(row);
    row = [];
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') (c += '"'), i++;
      else if (ch === '"') quoted = false;
      else c += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) (row.push(c), (c = ''));
    else if (ch === '\n') endRow();
    else if (ch !== '\r') c += ch;
  }
  if (c !== '' || row.length) endRow();
  return rows;
}

// --- what goes out -------------------------------------------------------------------------------------------------

const hhmm = (ms: number) => new Date(ms).toTimeString().slice(0, 5);

export async function weightCsv(db: Db): Promise<string> {
  const rows = await db.all<{ measured_at: number; weight_kg: number }>('SELECT measured_at, weight_kg FROM weigh_ins WHERE deleted = 0 ORDER BY measured_at');
  return toCsv([['date', 'time', 'weight_kg'], ...rows.map((r) => [localDate(new Date(r.measured_at)), hhmm(r.measured_at), r.weight_kg])]);
}

export async function foodCsv(db: Db): Promise<string> {
  const rows = await db.all<Record<string, Cell>>(
    `SELECT m.date, m.slot, i.name, i.amount, i.unit, i.grams, i.kcal, i.protein_g, i.carbs_g, i.fat_g
     FROM meal_items i JOIN meals m ON m.id = i.meal_id
     WHERE i.deleted = 0 AND m.deleted = 0 ORDER BY m.date, m.eaten_at, i.position`,
  );
  return toCsv([['date', 'meal', 'food', 'amount', 'unit', 'grams', 'kcal', 'protein_g', 'carbs_g', 'fat_g'], ...rows.map((r) => [r.date!, r.slot!, r.name!, r.amount!, r.unit!, r.grams!, r.kcal!, r.protein_g!, r.carbs_g!, r.fat_g!])]);
}

export async function workoutCsv(db: Db): Promise<string> {
  const rows = await db.all<{ date: string; workout: string; exercise: string; set_index: number; weight_kg: number; reps: number; effort: number | null; is_warmup: number }>(
    `SELECT s.date, s.name AS workout, COALESCE(e.name, t.exercise_id) AS exercise, t.set_index, t.weight_kg, t.reps, t.effort, t.is_warmup
     FROM sets t JOIN sessions s ON s.id = t.session_id LEFT JOIN exercises e ON e.id = t.exercise_id
     WHERE t.deleted = 0 AND s.deleted = 0 AND t.done_at IS NOT NULL ORDER BY s.started_at, t.position, t.set_index`,
  );
  return toCsv([['date', 'workout', 'exercise', 'set', 'weight_kg', 'reps', 'effort', 'warmup'], ...rows.map((r) => [r.date, r.workout, r.exercise, r.set_index + 1, r.weight_kg, r.reps, r.effort, r.is_warmup ? 'yes' : ''])]);
}

// --- weigh-ins in -------------------------------------------------------------------------------------------------

export interface WeighIn {
  measuredAt: number;
  weightKg: number;
}

const unitIn = (h: string): 'kg' | 'lb' | null => (/(^|[^a-z])(lbs?|pounds?)([^a-z]|$)/.test(h) ? 'lb' : /(^|[^a-z])(kgs?|kilograms?)([^a-z]|$)/.test(h) ? 'kg' : null);

/** ISO dates and times only. 03/04/2026 could be either month, so it is skipped rather than guessed. */
function when(date: string, time: string): number | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  if (d) {
    const t = /^(\d{1,2}):(\d{2})/.exec(time.trim());
    const at = new Date(+d[1]!, +d[2]! - 1, +d[3]!, t ? +t[1]! : 12, t ? +t[2]! : 0);
    return at.getMonth() === +d[2]! - 1 ? at.getTime() : null; // 2026-02-31 rolls over; refuse it
  }
  if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(date.trim())) return null;
  const ms = new Date(date.trim().replace(' ', 'T')).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/** Reads a weigh-in CSV in the shape most apps export: a date column and a weight column, in any order. */
export function parseWeighIns(text: string, fallback: 'kg' | 'lb'): { rows: WeighIn[]; skipped: number } {
  const table = parseCsv(text);
  if (table.length === 0) throw new Error('The file is empty.');
  const head = table[0]!.map((h) => h.trim().toLowerCase());
  const dateCol = head.findIndex((h) => /date|stamp|^day$/.test(h));
  const weightCol = head.findIndex((h) => /weight|mass/.test(h) && !/goal|target/.test(h));
  if (dateCol < 0 || weightCol < 0) throw new Error('Could not find a date and a weight column in the first line.');
  const timeCol = head.findIndex((h, i) => i !== dateCol && h === 'time');
  const unit = unitIn(head[weightCol]!) ?? fallback;

  const rows: WeighIn[] = [];
  let skipped = 0;
  for (const r of table.slice(1)) {
    const raw = (r[weightCol] ?? '').trim().replace(/^(\d+),(\d+)$/, '$1.$2');
    const n = /^\d+(\.\d+)?$/.test(raw) ? Number(raw) : NaN;
    const kg = unit === 'lb' ? lbToKg(n) : n;
    const at = when(r[dateCol] ?? '', timeCol >= 0 ? (r[timeCol] ?? '') : '');
    if (at === null || !(kg >= 20 && kg <= 500)) skipped += 1;
    else rows.push({ measuredAt: at, weightKg: Math.round(kg * 100) / 100 });
  }
  return { rows, skipped };
}

/** Adds the weigh-ins you do not already have (same moment and same weight), as ordinary synced rows. */
export async function importWeighIns(db: Db, store: Store, rows: WeighIn[]): Promise<{ added: number; duplicates: number }> {
  const have = new Set((await db.all<{ measured_at: number; weight_kg: number }>('SELECT measured_at, weight_kg FROM weigh_ins WHERE deleted = 0')).map((r) => `${r.measured_at}/${r.weight_kg}`));
  const fresh = rows.filter((r) => {
    const k = `${r.measuredAt}/${r.weightKg}`;
    return !have.has(k) && (have.add(k), true);
  });
  await store.batch(async (tx) => {
    for (const r of fresh) await tx.insert('weigh_ins', { measured_at: r.measuredAt, weight_kg: r.weightKg, source: 'import' });
  });
  return { added: fresh.length, duplicates: rows.length - fresh.length };
}
