import { catalogVersion, exercises, foods } from '@fitness/data';
import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../db/migrate';
import { seedCatalog } from '../db/seed';
import { memoryDb } from '../db/testDb';
import type { Db } from '../db/types';
import { rankSwaps, swapCandidates, type SwapExercise } from './swap';

const ex = (id: string, over: Partial<SwapExercise> = {}): SwapExercise => ({ id, name: id, equipment: 'barbell', mechanic: 'compound', force: 'push', category: 'strength', primary: ['chest'], ...over });

describe('rankSwaps', () => {
  const bench = ex('bench');

  it('offers what trains the same muscle, and never the exercise itself', () => {
    const r = rankSwaps(bench, [bench, ex('dumbbell-press', { equipment: 'dumbbell' }), ex('squat', { primary: ['quadriceps'] })]);
    expect(r.map((x) => x.id)).toEqual(['dumbbell-press']);
  });

  it('puts a different kind of equipment first: the point is that the first choice is taken', () => {
    const r = rankSwaps(bench, [ex('barbell-incline', { equipment: 'barbell' }), ex('dumbbell-press', { equipment: 'dumbbell' }), ex('machine-press', { equipment: 'machine' })]);
    expect(r[0]!.equipment).not.toBe('barbell');
    expect(r.at(-1)!.id).toBe('barbell-incline');
  });

  it('prefers the same kind of movement (compound with compound, push with push)', () => {
    const r = rankSwaps(bench, [ex('fly', { equipment: 'cable', mechanic: 'isolation' }), ex('dumbbell-press', { equipment: 'dumbbell' })]);
    expect(r[0]!.id).toBe('dumbbell-press');
  });

  it('counts a shared main muscle, and needs one', () => {
    const r = rankSwaps(ex('row', { primary: ['middle back'] }), [ex('pulldown', { primary: ['lats'], equipment: 'cable' }), ex('t-bar', { primary: ['middle back'], equipment: 'machine' })]);
    expect(r.map((x) => x.id)).toEqual(['t-bar']);
  });

  it('leaves out stretches, foam rolling and anything not strength training', () => {
    const r = rankSwaps(bench, [ex('stretch', { category: 'stretching', equipment: 'body only' }), ex('roll', { equipment: 'foam roll', category: 'strength' }), ex('dumbbell-press', { equipment: 'dumbbell' })]);
    expect(r.map((x) => x.id)).toEqual(['dumbbell-press']);
  });

  it('is stable: the same input always gives the same order', () => {
    const list = [ex('b', { equipment: 'dumbbell' }), ex('a', { equipment: 'dumbbell' }), ex('c', { equipment: 'machine' })];
    expect(rankSwaps(bench, list).map((x) => x.id)).toEqual(rankSwaps(bench, [...list].reverse()).map((x) => x.id));
  });

  it('keeps at most `limit`', () => {
    const many = Array.from({ length: 30 }, (_, i) => ex(`e${i}`, { equipment: 'dumbbell' }));
    expect(rankSwaps(bench, many, 8)).toHaveLength(8);
  });

  it('copes with exercises that have no equipment or no muscles listed', () => {
    expect(rankSwaps(ex('x', { primary: [] }), [ex('y')])).toEqual([]);
    expect(rankSwaps(bench, [ex('z', { equipment: null })]).map((x) => x.id)).toEqual(['z']);
  });
});

describe('swapCandidates (against the real library)', () => {
  let db: Db;
  beforeEach(async () => {
    db = memoryDb();
    await migrate(db);
    await seedCatalog(db, { version: catalogVersion, exercises, foods });
  });

  it('offers real alternatives for a barbell squat that are not barbell squats', async () => {
    const c = await swapCandidates(db, 'Barbell_Squat', []);
    expect(c.length).toBeGreaterThanOrEqual(5);
    expect(c.every((x) => x.id !== 'Barbell_Squat')).toBe(true);
    expect(c[0]!.equipment).not.toBe('barbell');
    expect(c.every((x) => x.primary.includes('quadriceps'))).toBe(true);
  });

  it('leaves out exercises already in the workout', async () => {
    const all = await swapCandidates(db, 'Barbell_Squat', []);
    const without = await swapCandidates(db, 'Barbell_Squat', [all[0]!.id]);
    expect(without.map((x) => x.id)).not.toContain(all[0]!.id);
  });

  it('is empty for an exercise that is not in the library', async () => {
    expect(await swapCandidates(db, 'nope', [])).toEqual([]);
  });
});
