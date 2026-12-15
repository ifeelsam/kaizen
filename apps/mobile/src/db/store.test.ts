import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from './migrate';
import { createStore, type Store } from './store';
import { memoryDb } from './testDb';
import type { Db } from './types';

let db: Db;
let store: Store;
let now: number;

const outbox = () => db.all<{ table_name: string; row_id: string; queued_at: number }>('SELECT * FROM outbox ORDER BY queued_at');
const row = async (table: string, id: string) => (await db.all<Record<string, unknown>>(`SELECT * FROM ${table} WHERE id = ?`, [id]))[0];

beforeEach(async () => {
  db = memoryDb();
  await migrate(db);
  now = 1_700_000_000_000;
  store = createStore(db, { now: () => now });
});

describe('insert', () => {
  it('stamps id, updated_at, deleted = 0 and seq = null, and queues the row', async () => {
    const id = await store.insert('weigh_ins', { measured_at: now, weight_kg: 80.5 });
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    const r = await row('weigh_ins', id);
    expect(r).toMatchObject({ id, updated_at: now, deleted: 0, seq: null, weight_kg: 80.5, source: 'manual' });
    expect(await outbox()).toEqual([{ table_name: 'weigh_ins', row_id: id, queued_at: now }]);
  });

  it('refuses caller-supplied sync columns', async () => {
    for (const col of ['id', 'seq', 'deleted', 'updated_at']) {
      await expect(store.insert('weigh_ins', { measured_at: now, weight_kg: 80, [col]: 1 })).rejects.toThrow(/cannot be set/);
    }
    expect(await outbox()).toEqual([]);
  });

  it('rejects unknown tables and columns', async () => {
    await expect(store.insert('outbox', { row_id: 'x' })).rejects.toThrow(/not a synced table/);
    await expect(store.insert('weigh_ins', { measured_at: now, weight_kg: 80, bogus: 1 })).rejects.toThrow(/no column/);
  });

  it('writes nothing, not even an outbox row, when the insert fails', async () => {
    await store.insert('daily_steps', { date: '2026-12-14', steps: 1000 });
    await expect(store.insert('daily_steps', { date: '2026-12-14', steps: 2000 })).rejects.toThrow();
    expect((await outbox()).length).toBe(1);
  });
});

describe('update', () => {
  it('changes the row, bumps updated_at and keeps one outbox entry per row', async () => {
    const id = await store.insert('weigh_ins', { measured_at: now, weight_kg: 80 });
    now += 7 * 24 * 3600 * 1000; // edited a week later
    await store.update('weigh_ins', id, { weight_kg: 79.4 });
    expect(await row('weigh_ins', id)).toMatchObject({ weight_kg: 79.4, updated_at: now, deleted: 0 });
    expect(await outbox()).toEqual([{ table_name: 'weigh_ins', row_id: id, queued_at: now }]);
  });

  it('never moves updated_at backwards if the clock does', async () => {
    const id = await store.insert('weigh_ins', { measured_at: now, weight_kg: 80 });
    now -= 60_000;
    await store.update('weigh_ins', id, { weight_kg: 81 });
    expect((await row('weigh_ins', id))!.updated_at).toBe(1_700_000_000_001);
  });

  it('does not let a patch touch id, seq, deleted or updated_at', async () => {
    const id = await store.insert('weigh_ins', { measured_at: now, weight_kg: 80 });
    for (const col of ['id', 'seq', 'deleted', 'updated_at']) {
      await expect(store.update('weigh_ins', id, { [col]: 1 })).rejects.toThrow(/cannot be set/);
    }
  });

  it('throws for a row that does not exist and queues nothing', async () => {
    await expect(store.update('weigh_ins', 'nope', { weight_kg: 1 })).rejects.toThrow(/not found/);
    expect(await outbox()).toEqual([]);
  });

  it('throws for an empty patch', async () => {
    const id = await store.insert('weigh_ins', { measured_at: now, weight_kg: 80 });
    await expect(store.update('weigh_ins', id, {})).rejects.toThrow(/empty/);
  });
});

describe('remove', () => {
  it('soft-deletes: the row stays, deleted = 1, and it is queued', async () => {
    const id = await store.insert('weigh_ins', { measured_at: now, weight_kg: 80 });
    now += 1000;
    await store.remove('weigh_ins', id);
    expect(await row('weigh_ins', id)).toMatchObject({ deleted: 1, updated_at: now, weight_kg: 80 });
    expect(await outbox()).toEqual([{ table_name: 'weigh_ins', row_id: id, queued_at: now }]);
  });

  it('a deleted set can be removed again without error or a second outbox entry', async () => {
    const s = await store.insert('sessions', { date: '2026-12-14', name: 'Push', started_at: now });
    const id = await store.insert('sets', { session_id: s, exercise_id: 'bench', position: 0, set_index: 0, weight_kg: 60, reps: 8 });
    await store.remove('sets', id);
    await store.remove('sets', id);
    expect((await outbox()).filter((o) => o.row_id === id).length).toBe(1);
  });

  it('throws for a row that does not exist', async () => {
    await expect(store.remove('weigh_ins', 'nope')).rejects.toThrow(/not found/);
  });

  it('frees a deleted day for a new schedule override and step count', async () => {
    const a = await store.insert('schedule_overrides', { date: '2026-12-15', is_rest: 1 });
    await store.remove('schedule_overrides', a);
    await store.insert('schedule_overrides', { date: '2026-12-15', is_rest: 0 });
    const s = await store.insert('daily_steps', { date: '2026-12-15', steps: 10 });
    await store.remove('daily_steps', s);
    await store.insert('daily_steps', { date: '2026-12-15', steps: 20 });
  });
});

describe('every synced table accepts a write', () => {
  it('program, schedule, session, sets, meals, foods, steps, profile', async () => {
    const prog = await store.insert('programs', { name: 'Upper / Lower', started_on: '2026-12-14' });
    const day = await store.insert('program_days', { program_id: prog, position: 0, name: 'Upper', weekday: 0 });
    await store.insert('program_day_exercises', { program_day_id: day, position: 0, exercise_id: 'bench', target_sets: 3, rep_min: 6, rep_max: 10 });
    await store.insert('schedule_overrides', { date: '2026-12-16', program_day_id: day, short: 1 });
    const sess = await store.insert('sessions', { date: '2026-12-14', program_day_id: day, name: 'Upper', started_at: now });
    await store.insert('sets', { session_id: sess, exercise_id: 'bench', position: 0, set_index: 0, weight_kg: 60, reps: 8, done_at: now });
    const meal = await store.insert('meals', { date: '2026-12-14', eaten_at: now, slot: 'lunch' });
    await store.insert('meal_items', { meal_id: meal, position: 0, name: 'Roti', amount: 2, unit: 'roti', grams: 80, kcal: 240, protein_g: 8, carbs_g: 48, fat_g: 2 });
    await store.insert('custom_foods', { name: 'Home dal', kcal_100g: 120, protein_100g: 7, carbs_100g: 18, fat_100g: 2 });
    await store.insert('daily_steps', { date: '2026-12-14', steps: 3214 });
    await store.insert('profile', { sex: 'male', goal: 'maintain' });
    expect((await outbox()).length).toBe(11);
  });
});

describe('batch', () => {
  it('runs several writes as one unit and returns what the callback returns', async () => {
    const ids = await store.batch(async (tx) => {
      const prog = await tx.insert('programs', { name: 'P', started_on: '2026-12-14' });
      const day = await tx.insert('program_days', { program_id: prog, position: 0, name: 'Day 1' });
      return { prog, day };
    });
    expect(await row('programs', ids.prog)).toBeDefined();
    expect(await row('program_days', ids.day)).toMatchObject({ program_id: ids.prog });
    expect((await outbox()).length).toBe(2);
  });

  it('leaves nothing behind, rows or outbox, if a later write fails', async () => {
    await expect(
      store.batch(async (tx) => {
        await tx.insert('programs', { name: 'P', started_on: '2026-12-14' });
        await tx.insert('weigh_ins', { measured_at: now, weight_kg: 80 });
        await tx.insert('program_days', { program_id: 'no-such-program', position: 0, name: 'Day 1' }); // foreign key fails
      }),
    ).rejects.toThrow();
    expect(await db.all('SELECT 1 FROM programs')).toEqual([]);
    expect(await db.all('SELECT 1 FROM weigh_ins')).toEqual([]);
    expect(await outbox()).toEqual([]);
  });

  it('supports update and remove inside the batch', async () => {
    const id = await store.insert('weigh_ins', { measured_at: now, weight_kg: 80 });
    await store.batch(async (tx) => {
      await tx.update('weigh_ins', id, { weight_kg: 79 });
      await tx.remove('weigh_ins', id);
    });
    expect(await row('weigh_ins', id)).toMatchObject({ weight_kg: 79, deleted: 1 });
  });

  it('a failed batch does not poison the next write', async () => {
    await expect(store.batch(async (tx) => { await tx.insert('weigh_ins', { measured_at: now, weight_kg: 80 }); throw new Error('boom'); })).rejects.toThrow('boom');
    await store.insert('weigh_ins', { measured_at: now, weight_kg: 81 });
    expect((await outbox()).length).toBe(1);
  });
});

describe('onWrite', () => {
  it('fires once after each top-level write and once after a whole batch, not on failures or reads', async () => {
    let fired = 0;
    const s = createStore(db, { now: () => now, onWrite: () => void fired++ });
    const id = await s.insert('weigh_ins', { measured_at: now, weight_kg: 80 });
    expect(fired).toBe(1);
    await s.update('weigh_ins', id, { weight_kg: 81 });
    expect(fired).toBe(2);
    await s.remove('weigh_ins', id);
    expect(fired).toBe(3);
    await s.batch(async (tx) => {
      await tx.insert('weigh_ins', { measured_at: now, weight_kg: 1 });
      await tx.insert('weigh_ins', { measured_at: now, weight_kg: 2 });
    });
    expect(fired).toBe(4);
    await expect(s.insert('weigh_ins', { bogus: 1 })).rejects.toThrow();
    await expect(s.batch(async (tx) => { await tx.insert('weigh_ins', { measured_at: now, weight_kg: 3 }); throw new Error('boom'); })).rejects.toThrow('boom');
    expect(fired).toBe(4);
  });

  it('a hook that throws does not fail the write', async () => {
    const s = createStore(db, { now: () => now, onWrite: () => { throw new Error('hook'); } });
    await expect(s.insert('weigh_ins', { measured_at: now, weight_kg: 80 })).resolves.toMatch(/^[0-9a-f-]{36}$/);
  });
});
