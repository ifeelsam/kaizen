import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '../db/migrate';
import { MIGRATIONS } from '../db/migrations';
import { createStore } from '../db/store';
import { memoryDb } from '../db/testDb';
import { probeServer, signIn } from './account';
import { connectAccount, syncOnce } from './engine';
import { httpTransport } from './http';

// The real app code against the real Go server (built from ../../server and run on a free port with an empty data dir).
// Skipped when Go is not installed.
const hasGo = (() => {
  try {
    execFileSync('go', ['version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

const SCHEMA = MIGRATIONS[MIGRATIONS.length - 1]!.version;
let proc: ChildProcess;
let dir: string;
let url: string;

const freePort = () =>
  new Promise<number>((res) => {
    const s = createServer().listen(0, () => {
      const { port } = s.address() as { port: number };
      s.close(() => res(port));
    });
  });

beforeAll(async () => {
  if (!hasGo) return;
  dir = mkdtempSync(join(tmpdir(), 'fitness-e2e-'));
  const bin = join(dir, 'fitness');
  execFileSync('go', ['build', '-o', bin, './cmd/fitness'], { cwd: resolve(__dirname, '../../../../server') });
  const port = await freePort();
  url = `http://127.0.0.1:${port}`;
  proc = spawn(bin, [], { env: { ...process.env, ADDR: `127.0.0.1:${port}`, DATA_DIR: join(dir, 'data'), PUBLIC_URL: url }, stdio: 'ignore' });
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${url}/api/health`)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
}, 120_000);

afterAll(() => {
  proc?.kill();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

async function phone(clockStart: number) {
  const db = memoryDb();
  await migrate(db);
  const clock = { t: clockStart };
  const store = createStore(db, { now: () => clock.t });
  return { db, store, clock };
}

const T = Date.now() - 3600_000;
const live = (db: ReturnType<typeof memoryDb>, table: string) => db.all<Record<string, any>>(`SELECT * FROM ${table} WHERE deleted = 0 ORDER BY id`);

describe.skipIf(!hasGo)('the app and the Go server together', () => {
  it('a wiped phone restores everything from the server', async () => {
    const info = await probeServer(url);
    expect(info).toMatchObject({ needsSetup: true, schemaVersion: SCHEMA });

    // Phone A: set up the server, log some life, sync.
    const conn = await signIn(url, { mode: 'setup', name: 'sam', password: 'correct-horse', deviceName: 'Pixel' });
    const a = await phone(T);
    await a.store.insert('profile', { goal: 'lose', onboarded_at: T, kcal_target: 1720, protein_g_target: 145, units: 'imperial' });
    const session = await a.store.insert('sessions', { date: '2026-12-15', name: 'Upper', started_at: T, ended_at: T + 3_000_000, status: 'done' });
    const sets: string[] = [];
    for (let i = 0; i < 16; i++) sets.push(await a.store.insert('sets', { session_id: session, exercise_id: 'bench', position: 0, set_index: i, weight_kg: 60 + i, reps: 8, done_at: T + i * 1000 }));
    const meal = await a.store.insert('meals', { date: '2026-12-15', eaten_at: T, slot: 'lunch' });
    await a.store.insert('meal_items', { meal_id: meal, position: 0, food_id: 'roti', name: 'Roti', amount: 2, unit: 'piece', grams: 80, kcal: 240, protein_g: 8, carbs_g: 46, fat_g: 3 });
    await a.store.insert('weigh_ins', { measured_at: T, weight_kg: 73.4 });
    a.clock.t = T + 60_000;
    await a.store.remove('sets', sets[15]!); // a deleted set must come back as deleted, not as a set
    a.clock.t = Date.now();
    await a.store.update('sets', sets[0]!, { reps: 10 }); // an edit made later

    await connectAccount(a.db, a.clock.t);
    const report = await syncOnce(a.db, httpTransport(conn, SCHEMA), { now: () => a.clock.t });
    expect(report.pushed).toBeGreaterThan(20);
    expect(await a.db.all('SELECT * FROM outbox')).toEqual([]);

    // The phone is wiped. A fresh install signs in with the password and pulls.
    const again = await signIn(url, { mode: 'login', name: 'SAM', password: 'correct-horse', deviceName: 'New Pixel' });
    const b = await phone(Date.now());
    await connectAccount(b.db, Date.now());
    const restore = await syncOnce(b.db, httpTransport(again, SCHEMA));
    expect(restore.pulled).toBe(report.pushed);

    expect((await live(b.db, 'profile'))[0]).toMatchObject({ goal: 'lose', kcal_target: 1720, units: 'imperial' });
    expect(await live(b.db, 'sets')).toHaveLength(15);
    expect((await b.db.all<{ deleted: number }>('SELECT deleted FROM sets WHERE id = ?', [sets[15]!]))[0]!.deleted).toBe(1);
    expect((await b.db.all<{ reps: number }>('SELECT reps FROM sets WHERE id = ?', [sets[0]!]))[0]!.reps).toBe(10);
    expect((await live(b.db, 'meal_items'))[0]).toMatchObject({ name: 'Roti', kcal: 240, grams: 80 });
    expect((await live(b.db, 'weigh_ins'))[0]).toMatchObject({ weight_kg: 73.4 });
    expect(await b.db.all('SELECT * FROM outbox')).toEqual([]); // restoring sends nothing back
    expect((await syncOnce(b.db, httpTransport(again, SCHEMA))).pushed).toBe(0);
  });

  it('two phones of one person end up with the same data after changing things apart', async () => {
    const conn1 = await signIn(url, { mode: 'login', name: 'sam', password: 'correct-horse', deviceName: 'Phone 1' });
    const conn2 = await signIn(url, { mode: 'login', name: 'sam', password: 'correct-horse', deviceName: 'Phone 2' });
    const p1 = await phone(Date.now() - 2000);
    const p2 = await phone(Date.now() - 1000);
    await connectAccount(p1.db, Date.now());
    await connectAccount(p2.db, Date.now());
    const round = async () => {
      await syncOnce(p1.db, httpTransport(conn1, SCHEMA));
      await syncOnce(p2.db, httpTransport(conn2, SCHEMA));
    };
    await round();
    await round();
    // Both claim the same rest day; one logs a weigh-in each.
    await p1.store.insert('schedule_overrides', { date: '2027-01-02', is_rest: 1 });
    await p2.store.insert('schedule_overrides', { date: '2027-01-02', is_rest: 0, short: 1 });
    await p1.store.insert('weigh_ins', { measured_at: Date.now(), weight_kg: 73 });
    await p2.store.insert('weigh_ins', { measured_at: Date.now() + 1, weight_kg: 72.8 });
    for (let i = 0; i < 4; i++) await round();
    for (const t of ['schedule_overrides', 'weigh_ins']) {
      const x = (await live(p1.db, t)).map((r) => r.id);
      const y = (await live(p2.db, t)).map((r) => r.id);
      expect(x).toEqual(y);
    }
    expect(await live(p1.db, 'schedule_overrides')).toHaveLength(1);
    expect((await live(p1.db, 'weigh_ins')).length).toBeGreaterThanOrEqual(2);
  });

  it('a member only gets their own data, and a removed device is refused', async () => {
    const admin = await signIn(url, { mode: 'login', name: 'sam', password: 'correct-horse', deviceName: 'Phone 3' });
    const invite = await (await fetch(`${url}/api/invites`, { method: 'POST', headers: { Authorization: `Bearer ${admin.token}` } })).json();
    const alex = await signIn(url, { mode: 'invite', invite: invite.url, name: 'alex', password: 'alex-password', deviceName: 'Alex phone' });
    const c = await phone(Date.now());
    await connectAccount(c.db, Date.now());
    const result = await syncOnce(c.db, httpTransport(alex, SCHEMA));
    expect(result.pulled).toBe(0); // none of sam's rows
    await c.store.insert('weigh_ins', { measured_at: Date.now(), weight_kg: 90 });
    await syncOnce(c.db, httpTransport(alex, SCHEMA));

    await fetch(`${url}/api/devices/${alex.deviceId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${alex.token}` } });
    await c.store.insert('weigh_ins', { measured_at: Date.now() + 5, weight_kg: 89 });
    await expect(syncOnce(c.db, httpTransport(alex, SCHEMA))).rejects.toMatchObject({ code: 'unauthorized' });
    expect(await c.db.all('SELECT * FROM outbox')).toHaveLength(1); // nothing lost; it waits for a new sign-in
  });

  it('an app newer than the server is told to update the server', async () => {
    const conn = await signIn(url, { mode: 'login', name: 'sam', password: 'correct-horse', deviceName: 'Phone 4' });
    const p = await phone(Date.now());
    await expect(syncOnce(p.db, httpTransport(conn, SCHEMA + 1))).rejects.toMatchObject({ code: 'server_too_old' });
  });
});
