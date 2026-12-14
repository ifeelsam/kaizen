import { addDays, localDate } from '@fitness/stats';
import type { Store } from '../db/store';
import type { Db } from '../db/types';
import { planWrites, type WritableRow } from './writes';
import type { HcRecord, HcWrite, HealthBridge, Permission, ReadType, WriteType } from './types';

const DAY = 86_400_000;
const RECENT_DAYS = 30; // what Health Connect lets an app read without the history permission, and what a lost token re-reads
const HISTORY_DAYS = 365;

export interface SyncReport {
  status: 'ok' | 'unavailable' | 'update-required';
  read: Record<ReadType, 'ok' | 'skipped' | 'error'>;
  written: number;
  removed: number;
  errors: string[];
}

const READ_TYPES: ReadType[] = ['steps', 'weight', 'exercise'];
const round1 = (n: number) => Math.round(n * 10) / 10;
const tokenKey = (t: ReadType) => `hc_token_${t}`;

async function getState(db: Db, key: string): Promise<string | null> {
  return (await db.all<{ value: string }>('SELECT value FROM local_state WHERE key = ?', [key]))[0]?.value ?? null;
}
const setState = (db: Db, key: string, value: string) => db.run('INSERT INTO local_state (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [key, value]);

/**
 * One round of Health Connect sync: read what changed there, then write what changed here. Each type and each
 * direction is tried on its own, so one failure never blocks the rest and is simply retried next time.
 */
export async function syncHealth({ bridge, db, store, now }: { bridge: HealthBridge; db: Db; store: Store; now: number }): Promise<SyncReport> {
  const report: SyncReport = { status: 'ok', read: { steps: 'skipped', weight: 'skipped', exercise: 'skipped' }, written: 0, removed: 0, errors: [] };
  const status = await bridge.status();
  if (status !== 'available') return { ...report, status };

  const granted = new Set<Permission>(await bridge.granted());
  const days = granted.has('read:history') ? HISTORY_DAYS : RECENT_DAYS;

  for (const type of READ_TYPES) {
    if (!granted.has(`read:${type}`)) continue;
    try {
      await readType({ bridge, db, store, now, type, days });
      report.read[type] = 'ok';
    } catch (e) {
      report.read[type] = 'error';
      report.errors.push(`read ${type}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const writers: [WriteType, () => Promise<Candidate[]>, (c: Candidate) => HcWrite, string][] = [
    ['weight', () => weighIns(db), (c) => ({ kind: 'weight', clientRecordId: c.id, version: c.updatedAt, time: c.a, kg: c.n[0]! }), 'weigh_ins'],
    ['exercise', () => sessions(db), (c) => ({ kind: 'exercise', clientRecordId: c.id, version: c.updatedAt, start: c.a, end: c.b, title: c.name! }), 'sessions'],
    ['nutrition', () => meals(db), (c) => ({ kind: 'nutrition', clientRecordId: c.id, version: c.updatedAt, start: c.a, end: c.a, name: c.name, kcal: c.n[0]!, protein: c.n[1]!, carbs: c.n[2]!, fat: c.n[3]! }), 'meals'],
  ];
  for (const [type, load, toWrite, table] of writers) {
    if (!granted.has(`write:${type}`)) continue;
    try {
      const r = await writeType({ bridge, db, type, table, rows: await load(), toWrite });
      report.written += r.written;
      report.removed += r.removed;
    } catch (e) {
      report.errors.push(`write ${type}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return report;
}

// ───────────────────────── reading in ─────────────────────────

async function readType({ bridge, db, store, now, type, days }: { bridge: HealthBridge; db: Db; store: Store; now: number; type: ReadType; days: number }) {
  const apply = (upserts: HcRecord[], deletedIds: string[]) => applyRead({ bridge, db, store, type, upserts, deletedIds, now });
  const token = await getState(db, tokenKey(type));

  if (token !== null) {
    const changes = await bridge.getChanges(type, token);
    if (!changes.expired) {
      await apply(changes.upserts, changes.deletedIds);
      await setState(db, tokenKey(type), changes.nextToken);
      return;
    }
    days = RECENT_DAYS; // the token lapsed: read the recent past again, and the links below stop it duplicating anything
  }
  // First sync, or a lapsed token. Take the new token BEFORE reading so nothing that arrives meanwhile is missed.
  const fresh = await bridge.getChangesToken(type);
  await apply(await bridge.readSince(type, now - days * DAY), []);
  await setState(db, tokenKey(type), fresh);
}

async function applyRead({ bridge, db, store, type, upserts, deletedIds, now }: { bridge: HealthBridge; db: Db; store: Store; type: ReadType; upserts: HcRecord[]; deletedIds: string[]; now: number }) {
  const mine = bridge.ownPackage();
  const fromOthers = upserts.filter((r) => r.origin !== mine); // our own writes coming back are not "outside" data

  if (type === 'steps') {
    const dates = new Set<string>();
    for (const r of fromOthers) if (r.kind === 'steps') [r.start, r.end].forEach((t) => dates.add(localDate(new Date(t))));
    // A deleted steps record does not say which day it was on: re-count the last week.
    if (deletedIds.length > 0) for (let i = 0; i < 7; i++) dates.add(localDate(new Date(now - i * DAY)));
    if (dates.size === 0) return;
    const totals = await bridge.aggregateSteps([...dates].sort());
    for (const [date, steps] of Object.entries(totals)) {
      const [row] = await db.all<{ id: string; steps: number }>('SELECT id, steps FROM daily_steps WHERE date = ? AND deleted = 0', [date]);
      if (row) {
        if (row.steps !== steps) await store.update('daily_steps', row.id, { steps });
      } else if (steps > 0) await store.insert('daily_steps', { date, steps, source: 'health_connect' });
    }
    return;
  }

  const table = type === 'weight' ? 'weigh_ins' : 'activities';
  for (const r of fromOthers) {
    const values: Record<string, string | number | null> | null = r.kind === 'weight' ? { measured_at: r.time, weight_kg: r.kg } : r.kind === 'exercise' ? { started_at: r.start, ended_at: r.end, kind: String(r.exerciseType), title: r.title } : null;
    if (!values) continue;
    const [link] = await db.all<{ local_id: string }>('SELECT local_id FROM health_links WHERE local_table = ? AND hc_id = ?', [table, r.id]);
    if (link) {
      const [cur] = await db.all<Record<string, unknown>>(`SELECT * FROM ${table} WHERE id = ?`, [link.local_id]);
      if (cur && Object.entries(values).some(([k, v]) => cur[k] !== v)) await store.update(table, link.local_id, values);
    } else {
      const id = await store.insert(table, { ...values, source: 'health_connect' });
      await db.run('INSERT INTO health_links (local_table, local_id, hc_id, version) VALUES (?, ?, ?, 0)', [table, id, r.id]);
    }
  }

  for (const hcId of deletedIds) {
    const [link] = await db.all<{ local_id: string }>('SELECT local_id FROM health_links WHERE local_table = ? AND hc_id = ?', [table, hcId]);
    if (!link) continue;
    const [row] = await db.all<{ source: string; deleted: number }>(`SELECT source, deleted FROM ${table} WHERE id = ?`, [link.local_id]);
    // A reading that came from Health Connect goes when it goes there. One we wrote ourselves stays: deleting it in
    // Health Connect is not a decision to delete it here, and keeping its link stops it being written again.
    if (row?.source === 'health_connect') {
      if (!row.deleted) await store.remove(table, link.local_id);
      await db.run('DELETE FROM health_links WHERE local_table = ? AND local_id = ?', [table, link.local_id]);
    }
  }
}

// ───────────────────────── writing out ─────────────────────────

/** A local row as the writers see it: a = a time (ms), b = a second time, n = numbers. */
interface Candidate extends WritableRow {
  name: string | null;
  a: number;
  b: number;
  n: number[];
}

async function weighIns(db: Db): Promise<Candidate[]> {
  // Manual weigh-ins only: a reading that came from Health Connect must never be written back.
  const rows = await db.all<{ id: string; updated_at: number; deleted: number; measured_at: number; weight_kg: number }>(
    "SELECT id, updated_at, deleted, measured_at, weight_kg FROM weigh_ins WHERE source = 'manual' AND (deleted = 0 OR id IN (SELECT local_id FROM health_links WHERE local_table = 'weigh_ins'))",
  );
  return rows.map((r) => ({ id: r.id, updatedAt: r.updated_at, deleted: r.deleted === 1, name: null, a: r.measured_at, b: r.measured_at, n: [r.weight_kg] }));
}

async function sessions(db: Db): Promise<Candidate[]> {
  const rows = await db.all<{ id: string; updated_at: number; deleted: number; status: string; name: string; started_at: number; ended_at: number | null }>(
    "SELECT id, updated_at, deleted, status, name, started_at, ended_at FROM sessions WHERE (deleted = 0 AND status = 'done') OR id IN (SELECT local_id FROM health_links WHERE local_table = 'sessions')",
  );
  return rows.map((r) => ({ id: r.id, updatedAt: r.updated_at, deleted: r.deleted === 1 || r.status !== 'done', name: r.name, a: r.started_at, b: r.ended_at ?? r.started_at, n: [] }));
}

async function meals(db: Db): Promise<Candidate[]> {
  const rows = await db.all<{ id: string; updated_at: number; deleted: number; slot: string | null; eaten_at: number; items: number; last_item: number | null; kcal: number | null; p: number | null; c: number | null; f: number | null }>(
    `SELECT m.id, m.updated_at, m.deleted, m.slot, m.eaten_at,
            SUM(CASE WHEN i.deleted = 0 THEN 1 ELSE 0 END) AS items, MAX(i.updated_at) AS last_item,
            SUM(CASE WHEN i.deleted = 0 THEN i.kcal END) AS kcal, SUM(CASE WHEN i.deleted = 0 THEN i.protein_g END) AS p,
            SUM(CASE WHEN i.deleted = 0 THEN i.carbs_g END) AS c, SUM(CASE WHEN i.deleted = 0 THEN i.fat_g END) AS f
       FROM meals m LEFT JOIN meal_items i ON i.meal_id = m.id
      WHERE m.deleted = 0 OR m.id IN (SELECT local_id FROM health_links WHERE local_table = 'meals')
      GROUP BY m.id`,
  );
  // A meal counts as changed when any of its items did, and as gone when it has no items left.
  return rows.map((r) => ({
    id: r.id,
    updatedAt: Math.max(r.updated_at, r.last_item ?? 0),
    deleted: r.deleted === 1 || (r.items ?? 0) === 0,
    name: r.slot ? r.slot[0]!.toUpperCase() + r.slot.slice(1) : null,
    a: r.eaten_at,
    b: r.eaten_at,
    n: [round1(r.kcal ?? 0), round1(r.p ?? 0), round1(r.c ?? 0), round1(r.f ?? 0)],
  }));
}

async function writeType({ bridge, db, type, table, rows, toWrite }: { bridge: HealthBridge; db: Db; type: WriteType; table: string; rows: Candidate[]; toWrite: (c: Candidate) => HcWrite }) {
  const links = new Map((await db.all<{ local_id: string; hc_id: string; version: number }>('SELECT local_id, hc_id, version FROM health_links WHERE local_table = ?', [table])).map((l) => [l.local_id, { hcId: l.hc_id, version: l.version }]));
  const plan = planWrites(rows, links);
  let written = 0;

  const items = plan.upsert.map((id) => toWrite(rows.find((r) => r.id === id)!));
  if (items.length > 0) {
    const ids = await bridge.write(items);
    for (const item of items) {
      const hcId = ids[item.clientRecordId];
      if (!hcId) continue; // not confirmed: no link, so it is tried again next time
      await db.run('INSERT INTO health_links (local_table, local_id, hc_id, version) VALUES (?, ?, ?, ?) ON CONFLICT (local_table, local_id) DO UPDATE SET hc_id = excluded.hc_id, version = excluded.version', [table, item.clientRecordId, hcId, item.version]);
      written += 1;
    }
  }
  if (plan.remove.length > 0) {
    await bridge.deleteByClientIds(type, plan.remove);
    for (const id of plan.remove) await db.run('DELETE FROM health_links WHERE local_table = ? AND local_id = ?', [table, id]);
  }
  return { written, removed: plan.remove.length };
}
