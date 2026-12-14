import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../db/migrate';
import { createStore, type Store } from '../db/store';
import { memoryDb } from '../db/testDb';
import type { Db } from '../db/types';
import { FakeBridge } from './fakeBridge';
import { syncHealth } from './sync';
import type { HcRecord } from './types';

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 14, 10, 0).getTime(); // 14 Dec 2026, 10:00 local
const ORIGIN = 'com.google.android.apps.fitness';

let db: Db;
let store: Store;
let bridge: FakeBridge;
let clock: number;
const all = <T>(sql: string, p: (string | number)[] = []) => db.all<T>(sql, p);
const run = () => syncHealth({ bridge, db, store, now: clock });

const weight = (id: string, daysAgo: number, kg: number, origin = ORIGIN): HcRecord => ({ kind: 'weight', id, time: NOW - daysAgo * DAY, kg, origin });
const walk = (id: string, daysAgo: number, minutes: number, title: string | null = null, origin = ORIGIN): HcRecord => ({ kind: 'exercise', id, start: NOW - daysAgo * DAY, end: NOW - daysAgo * DAY + minutes * 60_000, exerciseType: 79, title, origin });
const steps = (id: string, daysAgo: number, count = 500): HcRecord => ({ kind: 'steps', id, start: NOW - daysAgo * DAY, end: NOW - daysAgo * DAY + 60_000, count, origin: ORIGIN });
const localDay = (daysAgo: number) => {
  const d = new Date(NOW - daysAgo * DAY);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const hcWeights = () => all<{ id: string; measured_at: number; weight_kg: number; source: string; deleted: number }>("SELECT id, measured_at, weight_kg, source, deleted FROM weigh_ins WHERE source = 'health_connect' ORDER BY measured_at");
const token = async (type: string) => (await all<{ value: string }>('SELECT value FROM local_state WHERE key = ?', [`hc_token_${type}`]))[0]?.value;

beforeEach(async () => {
  db = memoryDb();
  await migrate(db);
  clock = NOW;
  store = createStore(db, { now: () => clock });
  bridge = new FakeBridge();
});

describe('first sync', () => {
  it('takes a changes token for each type it may read, before it reads', async () => {
    const r = await run();
    expect(bridge.calls.tokens.sort()).toEqual(['exercise', 'steps', 'weight']);
    expect(await token('weight')).toBe('weight:0');
    expect(r.read).toEqual({ steps: 'ok', weight: 'ok', exercise: 'ok' });
  });

  it('does not lose a reading that arrives while the first read is running: the token was taken before it', async () => {
    bridge.add(weight('w1', 5, 80));
    bridge.afterRead = (type) => {
      if (type !== 'weight') return;
      bridge.afterRead = null;
      bridge.add(weight('late', 0, 79.5));
    };
    await run();
    expect((await hcWeights()).map((r) => r.weight_kg)).toEqual([80]); // the read had already finished
    await run();
    expect((await hcWeights()).map((r) => r.weight_kg)).toEqual([80, 79.5]); // the next sync picks it up from the token
  });

  it('imports the last 30 days of weight, and leaves out older readings and our own', async () => {
    bridge.add(weight('w1', 5, 82.4));
    bridge.add(weight('w2', 40, 90));
    bridge.add(weight('w3', 3, 70, bridge.own));
    await run();
    const rows = await hcWeights();
    expect(rows.map((r) => [r.weight_kg, r.measured_at])).toEqual([[82.4, NOW - 5 * DAY]]);
    expect((await all<{ hc_id: string }>("SELECT hc_id FROM health_links WHERE local_table = 'weigh_ins'")).map((l) => l.hc_id)).toEqual(['w1']);
  });

  it('reads further back when the history permission was granted', async () => {
    bridge.perms.push('read:history');
    bridge.add(weight('old', 40, 90));
    await run();
    expect((await hcWeights()).map((r) => r.weight_kg)).toEqual([90]);
    expect(bridge.calls.readSince.find((c) => c.type === 'weight')!.since).toBe(NOW - 365 * DAY);
  });

  it('imports workouts done elsewhere as activities, not ours', async () => {
    bridge.add(walk('e1', 2, 35, 'Evening walk'));
    bridge.add(walk('e2', 1, 20, null, bridge.own));
    await run();
    const rows = await all<{ started_at: number; ended_at: number; kind: string; title: string | null; source: string }>('SELECT started_at, ended_at, kind, title, source FROM activities');
    expect(rows).toEqual([{ started_at: NOW - 2 * DAY, ended_at: NOW - 2 * DAY + 35 * 60_000, kind: '79', title: 'Evening walk', source: 'health_connect' }]);
  });

  it('turns steps into one total per local day, as Health Connect counts them', async () => {
    bridge.add(steps('s1', 1));
    bridge.add(steps('s2', 1, 300));
    bridge.add(steps('s3', 2));
    bridge.stepsByDate = { [localDay(1)]: 6400, [localDay(2)]: 3100 };
    await run();
    expect(await all('SELECT date, steps, source FROM daily_steps ORDER BY date')).toEqual([
      { date: localDay(2), steps: 3100, source: 'health_connect' },
      { date: localDay(1), steps: 6400, source: 'health_connect' },
    ]);
    expect(bridge.calls.aggregate[0]!.sort()).toEqual([localDay(2), localDay(1)].sort());
  });

  it('queues what it imported for sync, like any other record', async () => {
    bridge.add(weight('w1', 1, 80));
    bridge.add(walk('e1', 1, 30));
    await run();
    const tables = (await all<{ table_name: string }>('SELECT table_name FROM outbox')).map((o) => o.table_name).sort();
    expect(tables).toEqual(['activities', 'weigh_ins']);
  });
});

describe('later syncs read changes only', () => {
  beforeEach(async () => {
    bridge.add(weight('w1', 5, 82.4));
    await run();
    bridge.calls.readSince.length = 0;
  });

  it('adds new readings, edits an existing one in place, and removes a deleted one', async () => {
    bridge.add(weight('w2', 0, 81.8));
    await run();
    expect((await hcWeights()).map((r) => r.weight_kg)).toEqual([82.4, 81.8]);

    bridge.edit('w1', { kg: 82.0 } as Partial<HcRecord>);
    await run();
    expect((await hcWeights()).map((r) => r.weight_kg)).toEqual([82.0, 81.8]);

    bridge.remove('w2');
    await run();
    const rows = await hcWeights();
    expect(rows.map((r) => [r.weight_kg, r.deleted])).toEqual([[82.0, 0], [81.8, 1]]);
    expect(await all("SELECT 1 FROM health_links WHERE hc_id = 'w2'")).toEqual([]);
    expect(bridge.calls.readSince).toEqual([]); // never re-read the past
  });

  it('does nothing when nothing changed', async () => {
    const before = (await all('SELECT 1 FROM outbox')).length;
    await run();
    await run();
    expect((await all('SELECT 1 FROM outbox')).length).toBe(before);
    expect(await hcWeights()).toHaveLength(1);
  });

  it('ignores a change that is our own record coming back', async () => {
    bridge.add(weight('echo', 0, 99, bridge.own));
    await run();
    expect(await hcWeights()).toHaveLength(1);
  });
});

describe('an expired token', () => {
  it('reads the last 30 days again without duplicating what is already there', async () => {
    bridge.add(weight('w1', 5, 82.4));
    await run();
    bridge.add(weight('w2', 3, 81.9)); // arrived while the token was expiring
    bridge.expiredTokens.add((await token('weight'))!);
    await run();
    expect((await hcWeights()).map((r) => r.weight_kg)).toEqual([82.4, 81.9]);
    expect(bridge.calls.readSince.filter((c) => c.type === 'weight')).toHaveLength(2); // first import + the re-read
    expect(bridge.calls.readSince[bridge.calls.readSince.length - 1]!.since).toBe(NOW - 30 * DAY);
    expect(await token('weight')).toBe(`weight:${bridge.seq}`); // a fresh token, so the next sync is back to changes
  });

  it('only that type re-reads; the others carry on from their tokens', async () => {
    await run();
    bridge.expiredTokens.add((await token('exercise'))!);
    bridge.calls.readSince.length = 0;
    await run();
    expect(bridge.calls.readSince.map((c) => c.type)).toEqual(['exercise']);
  });
});

describe('steps changes', () => {
  it('re-counts only the days that changed, updating the stored total', async () => {
    bridge.add(steps('s1', 3));
    bridge.stepsByDate = { [localDay(3)]: 1000 };
    await run();
    bridge.calls.aggregate.length = 0;
    bridge.add(steps('s2', 0));
    bridge.stepsByDate = { [localDay(3)]: 1000, [localDay(0)]: 2500 };
    await run();
    expect(bridge.calls.aggregate).toEqual([[localDay(0)]]);
    expect(await all('SELECT date, steps FROM daily_steps ORDER BY date')).toEqual([{ date: localDay(3), steps: 1000 }, { date: localDay(0), steps: 2500 }]);

    bridge.add(steps('s3', 0));
    bridge.stepsByDate[localDay(0)] = 3000;
    await run();
    expect(await all('SELECT steps FROM daily_steps WHERE date = ?', [localDay(0)])).toEqual([{ steps: 3000 }]); // updated, not duplicated
  });

  it('a deleted steps record re-counts the last week, since the day it belonged to is not known', async () => {
    bridge.add(steps('s1', 1));
    bridge.stepsByDate = { [localDay(1)]: 900 };
    await run();
    bridge.calls.aggregate.length = 0;
    bridge.remove('s1');
    bridge.stepsByDate = { [localDay(1)]: 400 };
    await run();
    expect(bridge.calls.aggregate[0]).toHaveLength(7);
    expect(await all('SELECT steps FROM daily_steps WHERE date = ?', [localDay(1)])).toEqual([{ steps: 400 }]);
  });
});

describe('permissions and availability', () => {
  it('reads only the types it was allowed to, and says it skipped the rest', async () => {
    bridge.perms = ['read:weight'];
    bridge.add(weight('w1', 1, 80));
    bridge.add(walk('e1', 1, 30));
    const r = await run();
    expect(bridge.calls.tokens).toEqual(['weight']);
    expect(r.read).toEqual({ steps: 'skipped', weight: 'ok', exercise: 'skipped' });
    expect(await all('SELECT 1 FROM activities')).toEqual([]);
  });

  it('does nothing when Health Connect is missing or needs an update', async () => {
    bridge.availability = 'unavailable';
    expect((await run()).status).toBe('unavailable');
    bridge.availability = 'update-required';
    expect((await run()).status).toBe('update-required');
    expect(bridge.calls.tokens).toEqual([]);
  });

  it('one type failing does not stop the others, and its token stays so it is retried', async () => {
    bridge.add(weight('w1', 5, 80));
    await run();
    bridge.add(weight('w2', 1, 79));
    bridge.add(walk('e1', 1, 30));
    bridge.failChanges = 'weight';
    const before = await token('weight');
    const r = await run();
    expect(r.read).toMatchObject({ weight: 'error', exercise: 'ok' });
    expect(r.errors.join(' ')).toMatch(/weight/);
    expect(await token('weight')).toBe(before);
    expect(await all('SELECT 1 FROM activities')).toHaveLength(1);
    bridge.failChanges = null;
    expect((await run()).read.weight).toBe('ok');
    expect((await hcWeights()).map((x) => x.weight_kg)).toEqual([80, 79]);
  });
});

describe('writing weigh-ins out', () => {
  const manual = (kg: number) => store.insert('weigh_ins', { measured_at: NOW - 1000, weight_kg: kg, source: 'manual' });

  it('writes a manual weigh-in with our id and version, and keeps the Health Connect id', async () => {
    const id = await manual(81.2);
    const row = (await all<{ updated_at: number }>('SELECT updated_at FROM weigh_ins WHERE id = ?', [id]))[0]!;
    const r = await run();
    expect(r.written).toBe(1);
    expect(bridge.calls.writes).toEqual([{ kind: 'weight', clientRecordId: id, version: row.updated_at, time: NOW - 1000, kg: 81.2 }]);
    expect(await all("SELECT hc_id, version FROM health_links WHERE local_id = ?", [id])).toEqual([{ hc_id: 'hc-1', version: row.updated_at }]);
  });

  it('does not write again when nothing changed, however often it syncs', async () => {
    await manual(81.2);
    await run();
    await run();
    await run();
    expect(bridge.calls.writes).toHaveLength(1);
    expect(await all('SELECT 1 FROM weigh_ins')).toHaveLength(1); // and our own record coming back was not imported as a second row
  });

  it('writes an edit with a higher version, which replaces the old record', async () => {
    const id = await manual(81.2);
    await run();
    clock += 1000;
    await store.update('weigh_ins', id, { weight_kg: 80.9 });
    await run();
    const [first, second] = bridge.calls.writes;
    expect(second!.version).toBeGreaterThan(first!.version);
    expect(bridge.written.get(id)!.item).toMatchObject({ kg: 80.9 });
    expect(bridge.written.size).toBe(1);
  });

  it('removes the Health Connect record when the weigh-in is deleted', async () => {
    const id = await manual(81.2);
    await run();
    clock += 1000;
    await store.remove('weigh_ins', id);
    const r = await run();
    expect(r.removed).toBe(1);
    expect(bridge.calls.deletes).toEqual([{ type: 'weight', ids: [id] }]);
    expect(await all('SELECT 1 FROM health_links WHERE local_id = ?', [id])).toEqual([]);
    await run();
    expect(bridge.calls.deletes).toHaveLength(1);
  });

  it('never writes back a reading that came from Health Connect', async () => {
    bridge.add(weight('w1', 1, 80));
    await run();
    await run();
    expect(bridge.calls.writes).toEqual([]);
  });

  it('a deletion made in Health Connect of something we wrote does not delete the local row or bring it back', async () => {
    const id = await manual(81.2);
    await run();
    bridge.remove('hc-1');
    await run();
    await run();
    expect((await all<{ deleted: number }>('SELECT deleted FROM weigh_ins WHERE id = ?', [id]))[0]!.deleted).toBe(0);
    expect(bridge.calls.writes).toHaveLength(1);
  });

  it('writes nothing without the permission, and leaves it for later', async () => {
    bridge.perms = ['read:weight'];
    await manual(81.2);
    await run();
    expect(bridge.calls.writes).toEqual([]);
    bridge.perms.push('write:weight');
    await run();
    expect(bridge.calls.writes).toHaveLength(1);
  });

  it('a failed write leaves no link, so it is tried again', async () => {
    const id = await manual(81.2);
    bridge.failWrite = true;
    const r = await run();
    expect(r.errors.join(' ')).toMatch(/weight/);
    expect(await all('SELECT 1 FROM health_links')).toEqual([]);
    bridge.failWrite = false;
    await run();
    expect(await all('SELECT local_id FROM health_links')).toEqual([{ local_id: id }]);
  });
});

describe('writing workouts and meals out', () => {
  it('writes a finished workout as a strength session, and not one still running', async () => {
    const done = await store.insert('sessions', { date: '2026-12-14', name: 'Pull', started_at: NOW - 3_000_000, ended_at: NOW - 100_000, status: 'done' });
    await store.insert('sessions', { date: '2026-12-14', name: 'Running', started_at: NOW - 1000, status: 'active' });
    await run();
    expect(bridge.calls.writes).toEqual([expect.objectContaining({ kind: 'exercise', clientRecordId: done, start: NOW - 3_000_000, end: NOW - 100_000, title: 'Pull' })]);
  });

  it('removes a workout from Health Connect when it is discarded', async () => {
    const id = await store.insert('sessions', { date: '2026-12-14', name: 'Pull', started_at: NOW - 3_000_000, ended_at: NOW - 100_000, status: 'done' });
    await run();
    clock += 1000;
    await store.remove('sessions', id);
    await run();
    expect(bridge.calls.deletes).toEqual([{ type: 'exercise', ids: [id] }]);
  });

  it('writes a meal as one nutrition record with the totals of its items', async () => {
    const meal = await store.insert('meals', { date: '2026-12-14', eaten_at: NOW - 5000, slot: 'dinner' });
    await store.insert('meal_items', { meal_id: meal, position: 0, name: 'Roti', amount: 2, unit: 'roti', grams: 80, kcal: 237.6, protein_g: 7.8, carbs_g: 41.6, fat_g: 3 });
    await store.insert('meal_items', { meal_id: meal, position: 1, name: 'Dal', amount: 1, unit: 'katori', grams: 150, kcal: 180, protein_g: 9, carbs_g: 22.5, fat_g: 6 });
    await run();
    expect(bridge.calls.writes).toEqual([expect.objectContaining({ kind: 'nutrition', clientRecordId: meal, name: 'Dinner', kcal: 417.6, protein: 16.8, carbs: 64.1, fat: 9, start: NOW - 5000, end: NOW - 5000 })]);
  });

  it('a meal with no items is not written', async () => {
    await store.insert('meals', { date: '2026-12-14', eaten_at: NOW, slot: 'lunch' });
    await run();
    expect(bridge.calls.writes).toEqual([]);
  });

  it('a meal whose items changed after the last write is written again with a higher version', async () => {
    const meal = await store.insert('meals', { date: '2026-12-14', eaten_at: NOW - 5000, slot: 'lunch' });
    const item = await store.insert('meal_items', { meal_id: meal, position: 0, name: 'Roti', amount: 1, unit: 'roti', grams: 40, kcal: 100, protein_g: 3, carbs_g: 20, fat_g: 1 });
    await run();
    clock += 1000;
    await store.update('meal_items', item, { kcal: 200 });
    await run();
    const [a, b] = bridge.calls.writes;
    expect(b!.version).toBeGreaterThan(a!.version);
    expect((b as { kcal: number }).kcal).toBe(200);
  });
});
