import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../db/migrate';
import { createStore, type Store } from '../db/store';
import { memoryDb } from '../db/testDb';
import type { Db } from '../db/types';
import { loadActiveWorkout } from './active';
import { startFrom } from './cursor';
import { getDraft, getRestLength, loadSession, logSet, setDraft, setRestLength } from './db';

const NOW = 1_800_000_000_000;
let db: Db;
let store: Store;
beforeEach(async () => {
  db = memoryDb();
  await migrate(db);
  store = createStore(db, { now: () => NOW });
});

async function session(status: string, startedAt: number, sets: [exercise: string, position: number, kg: number, reps: number, done: boolean][]) {
  const id = await store.insert('sessions', { date: '2026-12-15', name: 'Legs', started_at: startedAt, status });
  const ids: string[] = [];
  const count: Record<number, number> = {};
  for (const [exercise_id, position, weight_kg, reps, done] of sets) {
    const set_index = (count[position] = (count[position] ?? -1) + 1);
    ids.push(await store.insert('sets', { session_id: id, exercise_id, position, set_index, weight_kg, reps, done_at: done ? startedAt : null }));
  }
  return { id, ids };
}
const start = async (id: string, i = 0) => {
  const e = (await loadSession(db, id)).exercises[0]!;
  return startFrom(e, e.sets[i]!);
};

describe('the numbers a set starts from', () => {
  it('is the plan the first time', async () => {
    const { id } = await session('active', NOW, [['rdl', 0, 60, 8, false]]);
    expect(await start(id)).toEqual({ weightKg: 60, reps: 8 });
  });

  it('is the reps of the same set last time, at the same weight', async () => {
    await session('done', NOW - 1e6, [['rdl', 0, 60, 10, true], ['rdl', 0, 60, 8, true]]);
    const { id } = await session('active', NOW, [['rdl', 0, 60, 9, false], ['rdl', 0, 60, 9, false], ['rdl', 0, 60, 9, false]]);
    expect([await start(id, 0), await start(id, 1), await start(id, 2)].map((x) => x.reps)).toEqual([10, 8, 8]);
  });

  it('is the plan when the weight has moved', async () => {
    await session('done', NOW - 1e6, [['rdl', 0, 60, 12, true]]);
    const { id } = await session('active', NOW, [['rdl', 0, 62.5, 8, false]]);
    expect(await start(id)).toEqual({ weightKg: 62.5, reps: 8 });
  });

  it('is what was just lifted, once a set is logged', async () => {
    const { id, ids } = await session('active', NOW, [['rdl', 0, 60, 8, false], ['rdl', 0, 60, 8, false]]);
    await logSet(store, ids[0]!, { weightKg: 65, reps: 7 }, NOW);
    expect(await start(id, 1)).toEqual({ weightKg: 65, reps: 7 });
    expect(await start(id, 0)).toEqual({ weightKg: 65, reps: 7 }); // the logged one shows what was logged
  });
});

describe('the draft', () => {
  it('puts every screen on the chosen exercise with its numbers', async () => {
    const { ids } = await session('active', NOW, [['rdl', 0, 60, 8, false], ['curl', 1, 20, 12, false]]);
    await setDraft(db, { setId: ids[1]!, weightKg: 22.5, reps: 11, at: NOW });
    const s = (await loadActiveWorkout(db, NOW))!.snapshot;
    expect(s).toMatchObject({ currentExerciseId: 'curl', setNumber: 1, draftAt: NOW, next: { weightKg: 22.5, reps: 11 } });
  });

  it('is ignored once its set is logged, removed, or from another workout', async () => {
    const { ids } = await session('active', NOW, [['rdl', 0, 60, 8, false], ['rdl', 0, 60, 8, false], ['curl', 1, 20, 12, false]]);
    await setDraft(db, { setId: ids[2]!, weightKg: 99, reps: 1, at: NOW });
    await logSet(store, ids[2]!, { weightKg: 20, reps: 12 }, NOW);
    expect((await loadActiveWorkout(db, NOW))!.snapshot).toMatchObject({ currentExerciseId: 'rdl', next: { weightKg: 60, reps: 8 } });
    await setDraft(db, { setId: 'gone', weightKg: 99, reps: 1, at: NOW });
    expect((await loadActiveWorkout(db, NOW))!.snapshot.next).toMatchObject({ weightKg: 60 });
    expect((await getDraft(db))!.setId).toBe('gone');
  });

  it('keeps a changed rest length for its own workout only', async () => {
    await setRestLength(db, 'a', 120_000);
    expect(await getRestLength(db, 'a')).toBe(120_000);
    expect(await getRestLength(db, 'b')).toBeNull();
  });
});
