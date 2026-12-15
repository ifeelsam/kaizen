import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../db/migrate';
import { createStore, type Store } from '../db/store';
import { memoryDb } from '../db/testDb';
import type { Db } from '../db/types';
import { loadExerciseGuide, loadExerciseImages } from './db';

let db: Db;
let store: Store;
let clock = 1_800_000_000_000;

beforeEach(async () => {
  db = memoryDb();
  await migrate(db);
  store = createStore(db, { now: () => clock++ });
  await db.run(
    `INSERT INTO exercises (id, name, category, primary_muscles, secondary_muscles, instructions, images) VALUES (?, ?, 'strength', ?, ?, ?, ?)`,
    ['pulldown', 'Lat Pulldown', '["lats"]', '["biceps","middle back"]', '["Sit down.","Pull the bar to your chest."]', '["Lat_Pulldown/0.jpg","Lat_Pulldown/1.jpg"]'],
  );
});

async function workout(date: string, status: string, sets: { kg: number; reps: number; done?: boolean; warm?: boolean }[], exerciseId = 'pulldown') {
  const id = await store.insert('sessions', { date, name: 'Pull', started_at: Date.parse(`${date}T09:00:00Z`), status });
  for (const [i, x] of sets.entries()) {
    await store.insert('sets', { session_id: id, exercise_id: exerciseId, position: 0, set_index: i, weight_kg: x.kg, reps: x.reps, is_warmup: x.warm ? 1 : 0, done_at: x.done === false ? null : 1 });
  }
  return id;
}

describe('loadExerciseGuide', () => {
  it('returns the library text and pictures', async () => {
    const g = (await loadExerciseGuide(db, 'pulldown'))!;
    expect(g).toMatchObject({ name: 'Lat Pulldown', primary: ['lats'], secondary: ['biceps', 'middle back'] });
    expect(g.instructions).toHaveLength(2);
    expect(g.images).toEqual(['Lat_Pulldown/0.jpg', 'Lat_Pulldown/1.jpg']);
    expect(g.history.sessions).toEqual([]);
  });

  it('is null for an exercise that is not in the library', async () => {
    expect(await loadExerciseGuide(db, 'nope')).toBeNull();
  });

  it('works out the history from finished workouts only, as the sets are now', async () => {
    await workout('2026-11-16', 'done', [{ kg: 25, reps: 10 }]);
    await workout('2026-12-04', 'done', [{ kg: 35, reps: 13 }, { kg: 35, reps: 12 }, { kg: 40, reps: 5, done: false }, { kg: 10, reps: 15, warm: true }]);
    await workout('2026-12-10', 'active', [{ kg: 100, reps: 1 }]);
    const h = (await loadExerciseGuide(db, 'pulldown'))!.history;
    expect(h.sessions.map((s) => s.date)).toEqual(['2026-12-04', '2026-11-16']);
    expect(h.sessions[0]!.sets).toEqual([{ weightKg: 35, reps: 13 }, { weightKg: 35, reps: 12 }]);
    expect(h.best).toEqual({ weightKg: 35, reps: 13, date: '2026-12-04' });
    expect(h.change).toEqual({ sinceDate: '2026-11-16', kg: 10 });
  });

  it('a deleted set or workout drops out, and other exercises are not mixed in', async () => {
    const id = await workout('2026-12-04', 'done', [{ kg: 35, reps: 13 }, { kg: 50, reps: 5 }]);
    const [big] = await db.all<{ id: string }>('SELECT id FROM sets WHERE weight_kg = 50');
    await store.remove('sets', big!.id);
    await workout('2026-12-05', 'done', [{ kg: 90, reps: 5 }], 'something-else');
    let h = (await loadExerciseGuide(db, 'pulldown'))!.history;
    expect(h.best).toMatchObject({ weightKg: 35 });
    await store.remove('sessions', id);
    h = (await loadExerciseGuide(db, 'pulldown'))!.history;
    expect(h.sessions).toEqual([]);
  });
});

describe('loadExerciseImages', () => {
  it('reads the pictures, and gives none for an unknown or picture-less exercise', async () => {
    expect(await loadExerciseImages(db, 'pulldown')).toEqual(['Lat_Pulldown/0.jpg', 'Lat_Pulldown/1.jpg']);
    expect(await loadExerciseImages(db, 'nope')).toEqual([]);
    await db.run(`INSERT INTO exercises (id, name, category, primary_muscles, secondary_muscles, instructions, images) VALUES ('x','X','strength','[]','[]','[]','[]')`);
    expect(await loadExerciseImages(db, 'x')).toEqual([]);
  });
});
