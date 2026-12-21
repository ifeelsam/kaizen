import type { SyncRecord } from '@fitness/api';
import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../db/migrate';
import { createStore, type Store } from '../db/store';
import { memoryDb } from '../db/testDb';
import type { Db } from '../db/types';
import { connectAccount, syncOnce } from './engine';
import { FakeServer } from './fakeServer';

const T0 = 1_797_300_000_000;
const DAY = 24 * 3600 * 1000;

interface Device {
  db: Db;
  store: Store;
  clock: { t: number };
}

async function device(start = T0): Promise<Device> {
  const db = memoryDb();
  await migrate(db);
  const clock = { t: start };
  return { db, clock, store: createStore(db, { now: () => clock.t }) };
}

let server: FakeServer;
beforeEach(() => {
  server = new FakeServer();
});

const sync = (d: Device) => syncOnce(d.db, server.transport(), { now: () => d.clock.t });
const get = async (d: Device, table: string, id: string) => (await d.db.all<Record<string, any>>(`SELECT * FROM ${table} WHERE id = ?`, [id]))[0];
const live = (d: Device, table: string) => d.db.all<Record<string, any>>(`SELECT * FROM ${table} WHERE deleted = 0 ORDER BY id`);
const outbox = (d: Device) => d.db.all<{ table_name: string; row_id: string }>('SELECT * FROM outbox');

/** Syncs every device in turn until a whole cycle sends nothing: the point where they should all agree. */
async function settle(...ds: Device[]) {
  for (let round = 0; round < 8; round++) {
    let pushed = 0;
    for (const d of ds) pushed += (await sync(d)).pushed;
    if (pushed === 0) return;
  }
  throw new Error('devices never settled');
}

async function setUp(d: Device) {
  const session = await d.store.insert('sessions', { date: '2026-12-15', name: 'Upper', started_at: d.clock.t, status: 'done' });
  const set = await d.store.insert('sets', { session_id: session, exercise_id: 'bench', position: 0, set_index: 0, weight_kg: 60, reps: 8, done_at: d.clock.t });
  return { session, set };
}

describe('a row travels from one phone to another', () => {
  it('pushes new rows, empties the outbox and records the server seq', async () => {
    const a = await device();
    const { session, set } = await setUp(a);
    const report = await sync(a);
    expect(report.pushed).toBe(2);
    expect(await outbox(a)).toEqual([]);
    expect((await get(a, 'sessions', session))!.seq).toBeGreaterThan(0);
    expect((await get(a, 'sets', set))!.seq).toBeGreaterThan(0);
    expect(server.rows.size).toBe(2);
  });

  it('delivers them to a second phone, which then has nothing to push back', async () => {
    const a = await device();
    const b = await device();
    const { session, set } = await setUp(a);
    await sync(a);
    const report = await sync(b);
    expect(report.pulled).toBeGreaterThanOrEqual(2);
    expect(await get(b, 'sets', set)).toMatchObject({ session_id: session, weight_kg: 60, reps: 8, deleted: 0 });
    expect(await outbox(b)).toEqual([]); // rows from the server are not sent back
    expect(report.pushed).toBe(0);
  });

  it('syncing again with nothing new sends and applies nothing', async () => {
    const a = await device();
    await setUp(a);
    await sync(a);
    const again = await sync(a);
    expect(again).toMatchObject({ pushed: 0, applied: 0, conflicts: 0 });
  });

  it('carries every kind of column: numbers, text, nulls and flags', async () => {
    const a = await device();
    const b = await device();
    const id = await a.store.insert('meals', { date: '2026-12-15', eaten_at: T0, slot: null, note: 'dinner' });
    await a.store.insert('weigh_ins', { measured_at: T0, weight_kg: 73.45 });
    await sync(a);
    await sync(b);
    expect(await get(b, 'meals', id)).toMatchObject({ date: '2026-12-15', eaten_at: T0, slot: null, note: 'dinner' });
    expect((await b.db.all<{ weight_kg: number }>('SELECT weight_kg FROM weigh_ins'))[0]!.weight_kg).toBe(73.45);
  });
});

describe('two phones changing the same row', () => {
  it('a set edited a week later wins on both', async () => {
    const a = await device();
    const b = await device();
    const { set } = await setUp(a);
    await settle(a, b);
    a.clock.t = T0 + 1000;
    await a.store.update('sets', set, { reps: 9 });
    b.clock.t = T0 + 7 * DAY; // b was offline for a week, then corrected the same set
    await b.store.update('sets', set, { reps: 12 });
    await settle(a, b);
    expect((await get(a, 'sets', set))!.reps).toBe(12);
    expect((await get(b, 'sets', set))!.reps).toBe(12);
  });

  it('an older edit that arrives late loses and is replaced by the newer one', async () => {
    const a = await device();
    const b = await device();
    const { set } = await setUp(a);
    await settle(a, b);
    b.clock.t = T0 + 5000;
    await b.store.update('sets', set, { reps: 12 });
    await sync(b); // the newer edit reaches the server first
    a.clock.t = T0 + 1000;
    await a.store.update('sets', set, { reps: 9 }); // a's older edit, pushed late
    await settle(a, b);
    expect((await get(a, 'sets', set))!.reps).toBe(12);
    expect((await get(b, 'sets', set))!.reps).toBe(12);
    expect(await outbox(a)).toEqual([]);
  });

  it('a deleted set stays deleted even if another phone edits it afterwards', async () => {
    const a = await device();
    const b = await device();
    const { set } = await setUp(a);
    await settle(a, b);
    a.clock.t = T0 + 1000;
    await a.store.remove('sets', set);
    b.clock.t = T0 + 9000; // b's edit is newer but b had not heard of the delete
    await b.store.update('sets', set, { reps: 20 });
    await settle(a, b);
    expect((await get(a, 'sets', set))!.deleted).toBe(1);
    expect((await get(b, 'sets', set))!.deleted).toBe(1);
  });

  it('a delete reaches the other phone, which keeps the tombstone rather than the row', async () => {
    const a = await device();
    const b = await device();
    const { set } = await setUp(a);
    await settle(a, b);
    a.clock.t = T0 + 1000;
    await a.store.remove('sets', set);
    await settle(a, b);
    expect(await get(b, 'sets', set)).toMatchObject({ deleted: 1 });
    expect(await live(b, 'sets')).toEqual([]);
  });

  it('an edit made while a push is in flight is not lost', async () => {
    const a = await device();
    const { set } = await setUp(a);
    await sync(a);
    a.clock.t = T0 + 1000;
    await a.store.update('sets', set, { reps: 10 });
    server.duringPush = async () => {
      a.clock.t = T0 + 2000;
      await a.store.update('sets', set, { reps: 11 });
      server.duringPush = null;
    };
    await sync(a);
    expect((await outbox(a)).map((r) => r.row_id)).toEqual([set]); // still waiting to go
    await sync(a);
    expect(server.rows.get(`sets/${set}`)!.data.reps).toBe(11);
    expect(await outbox(a)).toEqual([]);
  });
});

describe('when something goes wrong', () => {
  it('a failed push keeps everything in the outbox for next time', async () => {
    const a = await device();
    await setUp(a);
    server.failPush = true;
    await expect(sync(a)).rejects.toThrow('network down');
    expect(await outbox(a)).toHaveLength(2);
    server.failPush = false;
    expect((await sync(a)).pushed).toBe(2);
    expect(await outbox(a)).toEqual([]);
  });

  it('a lost reply is harmless: the rows are sent again and the server ignores the repeat', async () => {
    const a = await device();
    await setUp(a);
    server.loseNextPushReply = true;
    await expect(sync(a)).rejects.toThrow('connection dropped');
    expect(server.rows.size).toBe(2); // it did arrive
    const report = await sync(a);
    expect(report.pushed).toBe(2);
    expect(server.rows.size).toBe(2);
    expect(await outbox(a)).toEqual([]);
    expect(server.lastSeq).toBe(2); // no duplicate changes
  });

  it('a pull that fails halfway resumes from the last page that was applied', async () => {
    const a = await device();
    const b = await device();
    for (let i = 0; i < 1200; i++) await a.store.insert('weigh_ins', { measured_at: T0 + i, weight_kg: 70 + (i % 10) });
    await sync(a);
    server.pullCalls = [];
    server.failPullNumber = 2;
    await expect(sync(b)).rejects.toThrow('network down');
    expect((await b.db.all('SELECT id FROM weigh_ins')).length).toBe(500); // the first page landed
    server.pullCalls = [];
    await sync(b);
    expect(server.pullCalls[0]!.since).toBe(500); // it did not start over
    expect((await b.db.all('SELECT id FROM weigh_ins')).length).toBe(1200);
  });

  it('rows for tables or columns this app does not know are ignored, not fatal', async () => {
    const a = await device();
    const id = '01900000-0000-7000-8000-000000000001';
    server.put({ table: 'meals', id, updated_at: T0, deleted: false, data: { date: '2026-12-15', eaten_at: T0, note: 'hi', future_column: 'x' } });
    server.put({ table: 'from_the_future' as never, id: '01900000-0000-7000-8000-000000000002', updated_at: T0, deleted: false, data: {} });
    await sync(a);
    expect(await get(a, 'meals', id)).toMatchObject({ note: 'hi' });
    expect(await a.db.all("SELECT 1 FROM sqlite_master WHERE name = 'from_the_future'")).toEqual([]);
  });

  it('a child row that arrives before its parent is stored', async () => {
    const a = await device();
    const session = '01900000-0000-7000-8000-0000000000aa';
    server.put({ table: 'sets', id: '01900000-0000-7000-8000-0000000000bb', updated_at: T0, deleted: false, data: { session_id: session, exercise_id: 'x', position: 0, set_index: 0, weight_kg: 1, reps: 1, is_warmup: 0 } });
    server.put({ table: 'sessions', id: session, updated_at: T0, deleted: false, data: { date: '2026-12-15', name: 'N', started_at: T0, status: 'done' } });
    await sync(a);
    expect(await live(a, 'sets')).toHaveLength(1);
    expect(await live(a, 'sessions')).toHaveLength(1);
    expect(await a.db.all('PRAGMA foreign_keys')).toEqual([{ foreign_keys: 1 }]); // and checking is back on
  });

  it('a page that fails to apply leaves nothing half-done and does not move the position', async () => {
    const a = await device();
    server.put({ table: 'weigh_ins', id: '01900000-0000-7000-8000-000000000011', updated_at: T0, deleted: false, data: { measured_at: T0, weight_kg: 70, source: 'manual' } });
    // A set with no exercise_id breaks a NOT NULL column: this page cannot be applied.
    server.put({ table: 'sets', id: '01900000-0000-7000-8000-000000000012', updated_at: T0, deleted: false, data: { session_id: 'x' } });
    await expect(sync(a)).rejects.toThrow();
    expect(await a.db.all('SELECT id FROM weigh_ins')).toEqual([]); // the good row on the same page was rolled back too
    expect(await a.db.all("SELECT value FROM local_state WHERE key = 'sync_cursor'")).toEqual([]);
    expect(await a.db.all('PRAGMA foreign_keys')).toEqual([{ foreign_keys: 1 }]); // checking comes back even after a failure
  });

  it('does not loop forever if the server keeps saying there is more', async () => {
    const a = await device();
    const t = server.transport();
    const stuck = { ...t, pull: async (since: number) => ({ records: [] as SyncRecord[], next_seq: since, has_more: true, server_time: 0 }) };
    await expect(syncOnce(a.db, stuck, { now: () => T0 })).rejects.toThrow(/not advancing/);
  });
});

describe('two phones claiming the same slot', () => {
  it('both set a rest day for the same date: one survives, the same one everywhere', async () => {
    const a = await device();
    const b = await device();
    await a.store.insert('schedule_overrides', { date: '2026-12-16', is_rest: 1 });
    b.clock.t = T0 + 1000;
    const bRow = await b.store.insert('schedule_overrides', { date: '2026-12-16', is_rest: 0, short: 1 });
    await settle(a, b);
    for (const d of [a, b]) {
      const rows = await live(d, 'schedule_overrides');
      expect(rows).toHaveLength(1);
      expect(rows[0]!.id).toBe(bRow); // the newer one
    }
    expect(await outbox(a)).toEqual([]);
    expect(await outbox(b)).toEqual([]);
    expect((await sync(a)).conflicts).toBe(0); // and it stays settled
  });

  it('the phone whose row loses tells the server, so the loss does not depend on another phone doing it', async () => {
    const a = await device();
    const x = await a.store.insert('schedule_overrides', { date: '2026-12-16', is_rest: 1 });
    await sync(a);
    server.put({ table: 'schedule_overrides', id: '01900000-0000-7000-8000-0000000000cc', updated_at: T0 + 5000, deleted: false, data: { date: '2026-12-16', is_rest: 0, short: 1 } });
    const report = await sync(a);
    expect(report.conflicts).toBe(1);
    expect((await get(a, 'schedule_overrides', x))!.deleted).toBe(1);
    expect((await outbox(a)).map((r) => r.row_id)).toEqual([x]);
    await sync(a);
    expect(server.rows.get(`schedule_overrides/${x}`)!.deleted).toBe(true);
  });

  it('both log steps for the same day', async () => {
    const a = await device();
    const b = await device();
    await a.store.insert('daily_steps', { date: '2026-12-15', steps: 4000 });
    b.clock.t = T0 + 500;
    await b.store.insert('daily_steps', { date: '2026-12-15', steps: 6500 });
    await settle(a, b);
    for (const d of [a, b]) {
      const rows = await live(d, 'daily_steps');
      expect(rows).toHaveLength(1);
      expect(rows[0]!.steps).toBe(6500);
    }
  });

  it('steps updated while the server is unreachable are replaced, never added, when it comes back', async () => {
    const a = await device();
    const b = await device();
    const id = await a.store.insert('daily_steps', { date: '2026-12-15', steps: 4000 });
    await settle(a, b);
    server.failPush = true;
    a.clock.t += 1000;
    await a.store.update('daily_steps', id, { steps: 5000 }); // the count grew while offline
    await expect(sync(a)).rejects.toThrow('network down');
    server.failPush = false;
    await settle(a, b);
    for (const d of [a, b]) expect((await live(d, 'daily_steps')).map((r) => r.steps)).toEqual([5000]);
    expect([...server.rows.keys()].filter((k) => k.startsWith('daily_steps/'))).toHaveLength(1);
  });

  it('both favourite the same food', async () => {
    const a = await device();
    const b = await device();
    await a.store.insert('food_favourites', { food_id: 'roti' });
    await b.store.insert('food_favourites', { food_id: 'roti' });
    await settle(a, b);
    expect(await live(a, 'food_favourites')).toHaveLength(1);
    expect((await live(a, 'food_favourites'))[0]!.id).toBe((await live(b, 'food_favourites'))[0]!.id);
  });

  it('on an exact tie the same row wins on both phones (by id)', async () => {
    const a = await device();
    const b = await device();
    await a.store.insert('daily_steps', { date: '2026-12-15', steps: 1 });
    await b.store.insert('daily_steps', { date: '2026-12-15', steps: 2 }); // same clock, same millisecond
    await settle(a, b);
    expect((await live(a, 'daily_steps'))[0]!.id).toBe((await live(b, 'daily_steps'))[0]!.id);
  });

  it('two phones that each onboarded end with one profile', async () => {
    const a = await device();
    const b = await device();
    await a.store.insert('profile', { goal: 'lose', onboarded_at: T0 });
    b.clock.t = T0 + 60_000;
    const bProfile = await b.store.insert('profile', { goal: 'build', onboarded_at: T0 + 60_000 });
    await settle(a, b);
    for (const d of [a, b]) {
      const rows = await live(d, 'profile');
      expect(rows).toHaveLength(1);
      expect(rows[0]!.id).toBe(bProfile);
    }
  });

  it('a re-added row after a delete is a new row and does not clash with the tombstone', async () => {
    const a = await device();
    const b = await device();
    const first = await a.store.insert('food_favourites', { food_id: 'dal' });
    await settle(a, b);
    a.clock.t = T0 + 1000;
    await a.store.remove('food_favourites', first);
    a.clock.t = T0 + 2000;
    const second = await a.store.insert('food_favourites', { food_id: 'dal' });
    await settle(a, b);
    expect((await live(b, 'food_favourites')).map((r) => r.id)).toEqual([second]);
  });
});

describe('connecting an account', () => {
  it('queues every row on the phone, so data made before connecting reaches the server', async () => {
    const a = await device();
    const { set } = await setUp(a);
    await sync(a); // an earlier server drained the outbox
    server = new FakeServer(); // a different server, empty
    await connectAccount(a.db, T0 + 10);
    expect((await outbox(a)).map((r) => r.row_id)).toContain(set);
    await sync(a);
    expect(server.rows.size).toBe(2);
  });

  it('forgets the pull position so everything on the new server is fetched', async () => {
    const a = await device();
    server.put({ table: 'weigh_ins', id: '01900000-0000-7000-8000-000000000009', updated_at: T0, deleted: false, data: { measured_at: T0, weight_kg: 70, source: 'manual' } });
    await sync(a);
    await connectAccount(a.db, T0);
    server.pullCalls = [];
    await sync(a);
    expect(server.pullCalls[0]!.since).toBe(0);
  });
});

describe('a wiped phone', () => {
  it('gets everything back from the server', async () => {
    const old = await device();
    const { session, set } = await setUp(old);
    await old.store.insert('weigh_ins', { measured_at: T0, weight_kg: 74 });
    await old.store.insert('profile', { goal: 'lose', onboarded_at: T0, kcal_target: 1720 });
    await old.store.insert('custom_foods', { name: 'Mom dal', kcal_100g: 110, protein_100g: 7, carbs_100g: 16, fat_100g: 2 });
    await sync(old);

    const fresh = await device(T0 + 30 * DAY);
    await connectAccount(fresh.db, fresh.clock.t);
    await sync(fresh);
    expect(await get(fresh, 'sets', set)).toMatchObject({ session_id: session, reps: 8, weight_kg: 60 });
    expect((await live(fresh, 'profile'))[0]).toMatchObject({ goal: 'lose', kcal_target: 1720 });
    expect(await live(fresh, 'weigh_ins')).toHaveLength(1);
    expect((await live(fresh, 'custom_foods'))[0]).toMatchObject({ name: 'Mom dal' });
    expect(await outbox(fresh)).toEqual([]);
    const rows = server.rows.size;
    await sync(fresh);
    expect(server.rows.size).toBe(rows); // nothing new was invented
  });
});
