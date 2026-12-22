import { createApiClient, type Session, type SyncRecord } from '@fitness/api';
import type { LibraryExercise } from '@fitness/stats';
import { buildModel, type Model } from './model';

const KEY = 'kaizen_session';

export interface Login {
  token: string;
  user: Session['user'];
}

export const loadLogin = (): Login | null => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
};
export const saveLogin = (l: Login) => localStorage.setItem(KEY, JSON.stringify(l));
export const clearLogin = () => localStorage.removeItem(KEY);

/** A failed call, with the server's own message when it sent one. `status` 401 means the sign-in is no longer valid. */
export class ApiProblem extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
  }
}

export const client = (token?: string) => createApiClient(location.origin, token);

export async function call<T>(run: () => Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  let out;
  try {
    out = await run();
  } catch {
    throw new ApiProblem('Cannot reach the server.', 0, 'offline');
  }
  if (out.response.ok && out.data !== undefined) return out.data;
  if (out.response.status === 204) return undefined as T;
  const e = out.error as { error?: string; message?: string } | undefined;
  throw new ApiProblem(e?.message ?? `The server answered with an error (${out.response.status}).`, out.response.status, e?.error ?? 'server_error');
}

/** Pulls everything this person has synced, in pages, and builds the model. */
export async function loadModel(token: string): Promise<Model> {
  const c = client(token);
  const health = await call(() => c.GET('/api/health'));
  const records: SyncRecord[] = [];
  let since = 0;
  for (;;) {
    const page = await call(() => c.GET('/api/sync/pull', { params: { query: { since, limit: 500, schema_version: health.schema_version, observe: true } } }));
    records.push(...page.records);
    if (!page.has_more || page.next_seq <= since) break;
    since = page.next_seq;
  }
  return buildModel(records);
}

export interface Library {
  /** Everything done in sets and reps, by name. Stretches, cardio and foam rolling do not fit a program day. */
  exercises: LibraryExercise[];
  /** Exercises the ready-made programs use: they lead the search. */
  wellKnown: Set<string>;
  /** Every exercise's name, also those left out above. */
  names: Map<string, string>;
}

/** The server's exercise library. */
export async function loadLibrary(token: string): Promise<Library> {
  const c = client(token);
  const [list, templates] = await Promise.all([call(() => c.GET('/api/catalog/exercises')), call(() => c.GET('/api/catalog/templates'))]);
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const moves = Object.values((templates as { moves?: Record<string, Record<string, string | null>> }).moves ?? {});
  return {
    names: new Map(list.map((e) => [String(e.id), String(e.name)])),
    wellKnown: new Set(moves.flatMap((m) => [m.gym, m.dumbbells, m.bodyweight]).filter((x): x is string => typeof x === 'string')),
    exercises: list
      .filter((e) => e.category !== 'stretching' && e.category !== 'cardio' && e.equipment !== 'foam roll')
      .map((e) => ({ id: String(e.id), name: String(e.name), equipment: typeof e.equipment === 'string' ? e.equipment : null, primary: strings(e.primary), secondary: strings(e.secondary) }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/** Sends changed rows, as a phone would. All of them are saved or none. */
export async function pushRecords(token: string, records: SyncRecord[]): Promise<void> {
  if (records.length === 0) return;
  const c = client(token);
  const health = await call(() => c.GET('/api/health'));
  const out = await call(() => c.POST('/api/sync/push', { body: { schema_version: health.schema_version, records } }));
  if (out.results.some((r) => !r.applied)) throw new ApiProblem('Your phone changed this program in the meantime. Reload the page and try again.', 409, 'conflict');
}
