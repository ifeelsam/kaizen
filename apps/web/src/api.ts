import { createApiClient, type Session, type SyncRecord } from '@fitness/api';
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

/** Pulls everything this person has synced, in pages, and builds the model. The dashboard only reads. */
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

/** Exercise id to name, from the server's library. */
export async function loadExerciseNames(token: string): Promise<Map<string, string>> {
  const list = await call(() => client(token).GET('/api/catalog/exercises'));
  return new Map(list.map((e) => [String(e.id), String(e.name)]));
}
