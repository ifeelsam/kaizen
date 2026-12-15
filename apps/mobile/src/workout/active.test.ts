import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../db/migrate';
import { createStore, type Store } from '../db/store';
import { memoryDb } from '../db/testDb';
import type { Db } from '../db/types';
import { loadActiveWorkout } from './active';

let db: Db;
let store: Store;
beforeEach(async () => {
  db = memoryDb();
  await migrate(db);
  store = createStore(db);
});

describe('loadActiveWorkout', () => {
  it('is null with no workout, or only finished ones', async () => {
    expect(await loadActiveWorkout(db)).toBeNull();
    await store.insert('sessions', { date: '2026-12-15', name: 'Upper', started_at: 1, status: 'done' });
    expect(await loadActiveWorkout(db)).toBeNull();
  });

  it('finds the running workout', async () => {
    const id = await store.insert('sessions', { date: '2026-12-15', name: 'Pull', started_at: 5, status: 'active' });
    expect(await loadActiveWorkout(db)).toEqual({ id, name: 'Pull', startedAt: 5, endedAt: null });
  });

  it('a reopened workout keeps its original end, so its clock does not run', async () => {
    const id = await store.insert('sessions', { date: '2026-12-15', name: 'Pull', started_at: 5, ended_at: 65, status: 'active' });
    expect(await loadActiveWorkout(db)).toEqual({ id, name: 'Pull', startedAt: 5, endedAt: 65 });
  });

  it('ignores a deleted workout', async () => {
    const id = await store.insert('sessions', { date: '2026-12-15', name: 'Pull', started_at: 5, status: 'active' });
    await store.remove('sessions', id);
    expect(await loadActiveWorkout(db)).toBeNull();
  });
});
