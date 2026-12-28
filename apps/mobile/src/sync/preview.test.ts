import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../db/migrate';
import { createStore, type Store } from '../db/store';
import { memoryDb } from '../db/testDb';
import type { Db } from '../db/types';
import { connectAccount, disconnectAccount, isPaused, setPaused, syncOnce } from './engine';
import { FakeServer } from './fakeServer';
import { groupOf, keepPlan, localSummary, previewServer } from './preview';

const T0 = 1_797_300_000_000;
let server: FakeServer;
beforeEach(() => {
  server = new FakeServer();
});

async function phone(start = T0): Promise<{ db: Db; store: Store; clock: { t: number } }> {
  const db = memoryDb();
  await migrate(db);
  const clock = { t: start };
  return { db, clock, store: createStore(db, { now: () => clock.t }) };
}

async function plan(store: Store, name: string, goal: string, weekdays: number[]) {
  const profile = await store.insert('profile', { goal, kcal_target: goal === 'lose' ? 1800 : 2600, minutes_per_session: 45, onboarded_at: T0 });
  const id = await store.insert('programs', { name, started_on: '2026-12-01', active: 1 });
  for (const [position, weekday] of weekdays.entries()) await store.insert('program_days', { program_id: id, position, name: `Day ${position}`, weekday });
  return { id, profile };
}

describe('looking at an account before syncing', () => {
  it('describes the plan and counts finished workouts, meals and weigh-ins, without the deleted ones', async () => {
    const a = await phone();
    const { id } = await plan(a.store, 'Push / Pull / Legs', 'lose', [0, 2, 4]);
    await a.store.insert('sessions', { date: '2026-12-15', name: 'Push', started_at: T0, status: 'done' });
    await a.store.insert('sessions', { date: '2026-12-16', name: 'Pull', started_at: T0, status: 'active' });
    await a.store.insert('meals', { date: '2026-12-15', eaten_at: T0 });
    const gone = await a.store.insert('weigh_ins', { measured_at: T0, weight_kg: 80 });
    await a.store.insert('weigh_ins', { measured_at: T0, weight_kg: 79 });
    a.clock.t += 5000;
    await a.store.remove('weigh_ins', gone);
    const local = await localSummary(a.db);
    await syncOnce(a.db, server.transport());

    const found = await previewServer(server.transport());
    expect(found).toMatchObject({ plan: { id, name: 'Push / Pull / Legs', days: 3, minutes: 45, goal: 'lose' }, workouts: 1, meals: 1, weighIns: 1, changedAt: T0 + 5000 });
    expect(found).toEqual(local); // both sides are described the same way
  });

  it('reads every page, and counts a row once when it changes between pages', async () => {
    for (let i = 0; i < 1200; i++) server.put({ table: 'weigh_ins', id: `w${i}`, updated_at: T0, deleted: false, data: { date: '2026-12-15', measured_at: T0, weight_kg: 80 } });
    const t = server.transport();
    let calls = 0;
    const found = await previewServer({
      ...t,
      pull: async (since, limit) => {
        const page = await t.pull(since, limit);
        if (++calls === 1) server.put({ table: 'weigh_ins', id: 'w0', updated_at: T0 + 1, deleted: false, data: { weight_kg: 81 } });
        return page;
      },
    });
    expect(found).toMatchObject({ weighIns: 1200, rows: { body: 1200 }, plan: null });
  });

  it('finds nothing in a new account, and no plan when the only one was deleted', async () => {
    expect(await previewServer(server.transport())).toMatchObject({ plan: null, workouts: 0, changedAt: null });
    const a = await phone();
    const { id } = await plan(a.store, 'Old', 'gain', [0]);
    await a.store.remove('programs', id);
    expect((await localSummary(a.db)).plan).toBeNull();
  });
});

describe('connecting a phone that already has a plan', () => {
  async function both() {
    const a = await phone();
    const theirs = await plan(a.store, 'Server plan', 'lose', [0, 2, 4]);
    await syncOnce(a.db, server.transport());
    const b = await phone(T0 + 60_000);
    const ours = await plan(b.store, 'Phone plan', 'gain', [1, 3]);
    await b.store.insert('meals', { date: '2026-12-15', eaten_at: T0 });
    const found = await previewServer(server.transport());
    const local = await localSummary(b.db);
    await connectAccount(b.db, b.clock.t);
    await syncOnce(b.db, server.transport(), { now: () => b.clock.t });
    b.clock.t += 1000;
    return { a, b, theirs, ours, found, local };
  }
  const active = (db: Db) => db.all('SELECT name FROM programs WHERE deleted = 0 AND active = 1');
  const profile = (db: Db) => db.all('SELECT goal, kcal_target FROM profile WHERE deleted = 0');

  it('uses the server plan and its targets when that is chosen, and keeps the logs of both', async () => {
    const { a, b, found } = await both();
    await keepPlan(b.db, b.store, found, '2026-12-16');
    expect(await active(b.db)).toEqual([{ name: 'Server plan' }]);
    expect(await profile(b.db)).toEqual([{ goal: 'lose', kcal_target: 1800 }]);
    expect(await b.db.all('SELECT id FROM meals WHERE deleted = 0')).toHaveLength(1);
    // The choice reaches the other phone.
    await syncOnce(b.db, server.transport());
    await syncOnce(a.db, server.transport());
    expect(await active(a.db)).toEqual([{ name: 'Server plan' }]);
    expect(await profile(a.db)).toEqual([{ goal: 'lose', kcal_target: 1800 }]);
  });

  it('uses the plan of this phone when that is chosen', async () => {
    const { b, local } = await both();
    await keepPlan(b.db, b.store, local, '2026-12-16');
    await keepPlan(b.db, b.store, local, '2026-12-16'); // again after an interrupted sync: no harm
    expect(await active(b.db)).toEqual([{ name: 'Phone plan' }]);
    expect(await profile(b.db)).toEqual([{ goal: 'gain', kcal_target: 2600 }]);
  });
});

describe('progress and pausing', () => {
  it('reports rows by group as they are sent and received', async () => {
    const a = await phone();
    await plan(a.store, 'P', 'gain', [0]);
    await a.store.insert('weigh_ins', { measured_at: T0, weight_kg: 80 });
    const seen: string[] = [];
    await syncOnce(a.db, server.transport(), { onRows: (tables) => seen.push(...tables.map(groupOf)) });
    // Everything goes up and comes back once.
    expect(seen.filter((g) => g === 'plan')).toHaveLength(6);
    expect(seen.filter((g) => g === 'body')).toHaveLength(2);
  });

  it('remembers a pause until the server is disconnected or another one is connected', async () => {
    const { db } = await phone();
    expect(await isPaused(db)).toBe(false);
    await setPaused(db, true);
    expect(await isPaused(db)).toBe(true);
    await disconnectAccount(db);
    expect(await isPaused(db)).toBe(false);
    await setPaused(db, true);
    await connectAccount(db, T0);
    expect(await isPaused(db)).toBe(false);
  });
});
