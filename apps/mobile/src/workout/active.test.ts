import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../db/migrate';
import { createStore, type Store } from '../db/store';
import { memoryDb } from '../db/testDb';
import type { Db } from '../db/types';
import { loadActiveWorkout } from './active';
import { setRest } from './db';

let db: Db;
let store: Store;
let clock = 1_800_000_000_000;
beforeEach(async () => {
  db = memoryDb();
  await migrate(db);
  store = createStore(db, { now: () => clock });
});

async function workout(status: string, extra: Record<string, unknown> = {}) {
  const id = await store.insert('sessions', { date: '2026-12-15', name: 'Legs', started_at: clock - 600_000, status, ...extra });
  for (const i of [0, 1, 2]) await store.insert('sets', { session_id: id, exercise_id: 'squat', position: 0, set_index: i, weight_kg: 60, reps: 8 });
  return id;
}

describe('loadActiveWorkout', () => {
  it('is null with no workout, or only finished ones', async () => {
    expect(await loadActiveWorkout(db, clock)).toBeNull();
    await workout('done');
    expect(await loadActiveWorkout(db, clock)).toBeNull();
  });

  it('finds the running workout, its progress and its rest', async () => {
    const id = await workout('active');
    await setRest(db, { endAt: clock + 40_000, totalMs: 90_000 });
    const a = (await loadActiveWorkout(db, clock))!;
    expect(a.snapshot).toMatchObject({ id, name: 'Legs', exerciseCount: 1, setCount: 3, setsDone: 0, setsTotal: 3 });
    expect(a.snapshot.rest).toMatchObject({ leftMs: 40_000 });
  });

  it('ignores a deleted workout', async () => {
    const id = await workout('active');
    await store.remove('sessions', id);
    expect(await loadActiveWorkout(db, clock)).toBeNull();
  });

  it('measures activity from the last set that changed, or from the start if none did', async () => {
    const id = await workout('active', { started_at: clock - 5 * 3600_000 });
    const [first] = await db.all<{ id: string }>('SELECT id FROM sets WHERE session_id = ? ORDER BY set_index', [id]);
    const created = (await loadActiveWorkout(db, clock))!.lastActivityAt;
    expect(created).toBe(clock); // the sets were made just now
    clock += 2 * 3600_000;
    await store.update('sets', first!.id, { reps: 9 }); // a set logged two hours later
    expect((await loadActiveWorkout(db, clock))!.lastActivityAt).toBe(clock);
  });

  it('a reopened workout is active and keeps its original clock', async () => {
    await workout('active', { ended_at: clock - 600_000 + 42 * 60_000 });
    expect((await loadActiveWorkout(db, clock))!.snapshot.elapsedMs).toBe(42 * 60_000);
  });
});
