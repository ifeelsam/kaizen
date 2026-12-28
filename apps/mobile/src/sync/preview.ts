import type { SyncRecord } from '@fitness/api';
import type { Goal } from '@fitness/stats';
import { SYNCED_TABLES } from '../db/migrations';
import type { Store } from '../db/store';
import type { Db, Value } from '../db/types';
import { switchProgram } from '../program/db';
import type { Transport } from './types';

/** What the sync screen shows progress for. */
export type Group = 'plan' | 'logs' | 'body';
const GROUPS: Record<string, Group> = {
  profile: 'plan', programs: 'plan', program_days: 'plan', program_day_exercises: 'plan', schedule_overrides: 'plan',
  weigh_ins: 'body', measurements: 'body', daily_steps: 'body',
};
export const groupOf = (table: string): Group => GROUPS[table] ?? 'logs';

/** What an account, or this phone, holds: enough to recognise it before anything is combined. */
export interface Summary {
  plan: { id: string; name: string; days: number; minutes: number | null; goal: Goal } | null;
  /** The live profile's columns, to bring back its goal and targets if this plan is chosen. */
  profile: Record<string, unknown> | null;
  /** Every program here, so a phone signing in again to its own account is not asked to choose. */
  programIds: string[];
  workouts: number;
  meals: number;
  weighIns: number;
  /** When something here last changed. */
  changedAt: number | null;
  /** Rows of each kind, deleted ones too: what a full sync has to carry. */
  rows: Record<Group, number>;
}

type Row = Pick<SyncRecord, 'table' | 'id' | 'updated_at' | 'deleted' | 'data'>;

function summarise(all: Row[]): Summary {
  const live = (table: string) => all.filter((r) => r.table === table && !r.deleted);
  const profile = live('profile')[0]?.data ?? null;
  const programs = live('programs');
  const current = programs.filter((p) => p.data.active === 1).sort((a, b) => (a.id < b.id ? -1 : 1))[0]; // as currentId in program/db.ts
  const rows: Summary['rows'] = { plan: 0, logs: 0, body: 0 };
  for (const r of all) rows[groupOf(r.table)] += 1;
  return {
    plan: current && profile?.onboarded_at
      ? {
          id: current.id,
          name: String(current.data.name),
          days: live('program_days').filter((d) => d.data.program_id === current.id && d.data.weekday !== null).length,
          minutes: (profile.minutes_per_session as number | null) ?? null,
          goal: (profile.goal as Goal | null) ?? 'maintain',
        }
      : null,
    profile,
    programIds: programs.map((p) => p.id).sort(),
    workouts: live('sessions').filter((s) => s.data.status === 'done').length,
    meals: live('meals').length,
    weighIns: live('weigh_ins').length,
    changedAt: all.reduce<number | null>((t, r) => Math.max(t ?? 0, r.updated_at), null),
    rows,
  };
}

type Page = Awaited<ReturnType<Transport['pull']>>;
/** An account as it was read for the review. The pages are kept so the sync after it does not download them again. */
export type Found = Summary & { planRecords: SyncRecord[]; pages: Map<number, Page> };

/** Pulls from pages already read, then asks the server for whatever came after them. */
export const replay = (pages: Found['pages'], transport: Transport): Transport => ({
  ...transport,
  pull: async (since, limit) => {
    const page = pages.get(since);
    return page ? { ...page, has_more: true } : transport.pull(since, limit);
  },
});

/** Reads an account without changing anything here or there. */
export async function previewServer(transport: Transport): Promise<Found> {
  const pages: Found['pages'] = new Map();
  const all = new Map<string, SyncRecord>();
  for (let since = 0; ; ) {
    const page = await transport.pull(since, 500);
    for (const r of page.records) all.set(`${r.table}/${r.id}`, r); // a row changed meanwhile comes twice: the later one counts
    if (page.next_seq > since) pages.set(since, page);
    if (!page.has_more) break;
    if (page.next_seq <= since) throw new Error('The server says there is more but the sync position is not advancing.');
    since = page.next_seq;
  }
  const found = [...all.values()];
  return { ...summarise(found), planRecords: found.filter((r) => groupOf(r.table) === 'plan'), pages };
}

export async function localSummary(db: Db): Promise<Summary> {
  const all: Row[] = [];
  for (const table of SYNCED_TABLES) {
    for (const { id, updated_at, deleted, seq: _, ...data } of await db.all<Record<string, Value>>(`SELECT * FROM ${table}`)) {
      all.push({ table, id: String(id), updated_at: Number(updated_at), deleted: deleted === 1, data });
    }
  }
  return summarise(all);
}

/**
 * After a phone with its own plan was synced with an account that has another: makes the chosen one the current program,
 * with its goal and targets. Both programs stay in the list and all logs stay. Running it again changes nothing more.
 */
export async function keepPlan(db: Db, store: Store, chosen: Pick<Summary, 'plan' | 'profile'>, today: string): Promise<void> {
  const [mine] = await db.all<Record<string, Value>>('SELECT * FROM profile WHERE deleted = 0');
  if (mine && chosen.profile) {
    const patch = Object.fromEntries(Object.entries(chosen.profile).filter(([k, v]) => k in mine && v !== undefined && v !== mine[k])) as Record<string, Value>;
    if (Object.keys(patch).length > 0) await store.update('profile', String(mine.id), patch);
  }
  if (chosen.plan) await switchProgram(db, store, chosen.plan.id, today);
}
