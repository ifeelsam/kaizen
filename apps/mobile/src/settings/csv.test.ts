import { catalogVersion, exercises, foods } from '@fitness/data';
import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../db/migrate';
import { seedCatalog } from '../db/seed';
import { createStore, type Store } from '../db/store';
import { memoryDb } from '../db/testDb';
import type { Db } from '../db/types';
import { logMeal } from '../food/db';
import { foodCsv, importWeighIns, parseCsv, parseWeighIns, toCsv, weightCsv, workoutCsv } from './csv';

const NOW = Date.UTC(2026, 11, 14, 9);
let db: Db;
let store: Store;
beforeEach(async () => {
  db = memoryDb();
  await migrate(db);
  await seedCatalog(db, { version: catalogVersion, exercises, foods });
  store = createStore(db, { now: () => NOW });
});

describe('toCsv / parseCsv', () => {
  it('quotes commas, quotes and new lines, and reads them back', () => {
    const rows = [['a', 'b'], ['x, y', 'say "hi"'], ['two\nlines', '']];
    expect(toCsv(rows)).toBe('a,b\r\n"x, y","say ""hi"""\r\n"two\nlines",\r\n');
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });
  it('reads a file with a byte order mark, a missing last newline and semicolons', () => {
    expect(parseCsv('﻿a,b\n1,2')).toEqual([['a', 'b'], ['1', '2']]);
    expect(parseCsv('a;b\n1;2\n')).toEqual([['a', 'b'], ['1', '2']]);
  });
  it('drops blank lines', () => expect(parseCsv('a,b\n\n1,2\n\n')).toEqual([['a', 'b'], ['1', '2']]));
  it('protects a cell a spreadsheet would run as a formula', () => expect(toCsv([['=1+1', '-5', 'ok']])).toBe("'=1+1,-5,ok\r\n"));
});

describe('parseWeighIns', () => {
  const at = (s: string) => new Date(s).getTime();
  it('reads Date,Weight with kg as the fallback unit', () => {
    const r = parseWeighIns('Date,Weight\n2026-12-01,80.5\n2026-12-02,80.1', 'kg');
    expect(r.rows.map((x) => x.weightKg)).toEqual([80.5, 80.1]);
    expect(r.skipped).toBe(0);
  });
  it('takes the unit from the header over the fallback, and converts pounds', () => {
    const r = parseWeighIns('Date,Weight (lbs)\n2026-12-01,176.4', 'kg');
    expect(r.rows[0]!.weightKg).toBeCloseTo(80.0, 1);
    expect(parseWeighIns('date,weight_kg\n2026-12-01,80', 'lb').rows[0]!.weightKg).toBe(80);
  });
  it('uses the fallback unit when the header has none', () => {
    expect(parseWeighIns('Date,Weight\n2026-12-01,176.4', 'lb').rows[0]!.weightKg).toBeCloseTo(80.0, 1);
  });
  it('finds the columns wherever they are and takes a time when there is one', () => {
    const r = parseWeighIns('Note,Weight,Timestamp\nhi,80,2026-12-01T07:30:00Z', 'kg');
    expect(r.rows[0]).toEqual({ measuredAt: at('2026-12-01T07:30:00Z'), weightKg: 80 });
  });
  it('puts a date without a time at noon on that day, local time', () => {
    expect(parseWeighIns('Date,Weight\n2026-12-01,80', 'kg').rows[0]!.measuredAt).toBe(new Date(2026, 11, 1, 12).getTime());
  });
  it('accepts a decimal comma', () => expect(parseWeighIns('Date;Weight\n2026-12-01;80,5', 'kg').rows[0]!.weightKg).toBe(80.5));
  it('counts what it could not read instead of guessing', () => {
    const r = parseWeighIns('Date,Weight\nsoon,80\n2026-12-01,abc\n2026-12-02,5\n2026-12-03,900\n2026-12-04,81', 'kg');
    expect(r.rows.map((x) => x.weightKg)).toEqual([81]);
    expect(r.skipped).toBe(4);
  });
  it('skips a date that does not exist and one written 03/04/2026, which could be either month', () => {
    const r = parseWeighIns('Date,Weight\n2026-02-31,80\n03/04/2026,80\n2026-02-28,80', 'kg');
    expect(r.rows).toHaveLength(1);
    expect(r.skipped).toBe(2);
  });
  it('says what is missing when there are no columns it knows', () => {
    expect(() => parseWeighIns('foo,bar\n1,2', 'kg')).toThrow(/date and a weight/i);
    expect(() => parseWeighIns('', 'kg')).toThrow(/empty/i);
  });
});

describe('importWeighIns', () => {
  const rows = [{ measuredAt: NOW, weightKg: 80 }, { measuredAt: NOW + 86400000, weightKg: 79.5 }];
  it('adds them as imported weigh-ins and queues them', async () => {
    expect(await importWeighIns(db, store, rows)).toEqual({ added: 2, duplicates: 0 });
    expect(await db.all('SELECT weight_kg, source FROM weigh_ins ORDER BY measured_at')).toEqual([{ weight_kg: 80, source: 'import' }, { weight_kg: 79.5, source: 'import' }]);
    expect(await db.all('SELECT 1 FROM outbox')).toHaveLength(2);
  });
  it('skips one already there at that moment with that weight, so running it twice adds nothing', async () => {
    await importWeighIns(db, store, rows);
    expect(await importWeighIns(db, store, rows)).toEqual({ added: 0, duplicates: 2 });
  });
  it('keeps a different weight at the same moment, and a row you deleted can come back', async () => {
    const id = await store.insert('weigh_ins', { measured_at: NOW, weight_kg: 81 });
    expect((await importWeighIns(db, store, [rows[0]!])).added).toBe(1);
    await store.remove('weigh_ins', id);
    expect((await importWeighIns(db, store, [{ measuredAt: NOW, weightKg: 81 }])).added).toBe(1);
  });
});

describe('what goes out', () => {
  it('weight: a header and a row per weigh-in, oldest first, with the date', async () => {
    await store.insert('weigh_ins', { measured_at: NOW + 1000, weight_kg: 79.5 });
    await store.insert('weigh_ins', { measured_at: NOW, weight_kg: 80 });
    const out = parseCsv(await weightCsv(db));
    expect(out[0]).toEqual(['date', 'time', 'weight_kg']);
    expect(out.slice(1).map((r) => r[2])).toEqual(['80', '79.5']);
    expect(out[1]![0]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it('weight read back by the importer gives the same numbers', async () => {
    await store.insert('weigh_ins', { measured_at: NOW, weight_kg: 80.25 });
    const r = parseWeighIns(await weightCsv(db), 'kg');
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ weightKg: 80.25 });
    expect(Math.abs(r.rows[0]!.measuredAt - NOW)).toBeLessThan(60000);
  });
  it('food: a row per item with its meal, deleted ones left out', async () => {
    const item = { foodId: null, name: 'Roti, plain', amount: 2, unit: 'roti', grams: 80, kcal: 237.6, protein: 7.8, carbs: 41.6, fat: 3 };
    await logMeal(store, { date: '2026-12-14', eatenAt: NOW, slot: 'lunch', items: [item] });
    const gone = await logMeal(store, { date: '2026-12-15', eatenAt: NOW, slot: 'dinner', items: [item] });
    await store.remove('meals', gone);
    const out = parseCsv(await foodCsv(db));
    expect(out[0]).toEqual(['date', 'meal', 'food', 'amount', 'unit', 'grams', 'kcal', 'protein_g', 'carbs_g', 'fat_g']);
    expect(out).toHaveLength(2);
    expect(out[1]).toEqual(['2026-12-14', 'lunch', 'Roti, plain', '2', 'roti', '80', '237.6', '7.8', '41.6', '3']);
  });
  it('workouts: a row per done set with the exercise name, warm-ups marked, not-done sets left out', async () => {
    const s = await store.insert('sessions', { date: '2026-12-14', name: 'Push', started_at: NOW, ended_at: NOW + 3600000, status: 'done' });
    const ex = exercises[0]!;
    await store.insert('sets', { session_id: s, exercise_id: ex.id, position: 0, set_index: 0, weight_kg: 60, reps: 8, is_warmup: 1, done_at: NOW });
    await store.insert('sets', { session_id: s, exercise_id: ex.id, position: 0, set_index: 1, weight_kg: 80, reps: 5, effort: 8, done_at: NOW });
    await store.insert('sets', { session_id: s, exercise_id: ex.id, position: 0, set_index: 2, weight_kg: 80, reps: 0 }); // planned
    const out = parseCsv(await workoutCsv(db));
    expect(out[0]).toEqual(['date', 'workout', 'exercise', 'set', 'weight_kg', 'reps', 'effort', 'warmup']);
    expect(out.slice(1)).toEqual([
      ['2026-12-14', 'Push', ex.name, '1', '60', '8', '', 'yes'],
      ['2026-12-14', 'Push', ex.name, '2', '80', '5', '8', ''],
    ]);
  });
});
