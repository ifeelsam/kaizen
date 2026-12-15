import { createApiClient } from '@fitness/api';
import { SyncError, type Transport } from './types';

/** A request that has not answered in this long is given up on, so a server that is down or unreachable shows an error instead of waiting forever. */
export const REQUEST_TIMEOUT_MS = 20_000;

/** Wraps fetch so a request that gets no answer within `ms` is aborted (and reported as offline by `call`). */
export function withTimeout(ms: number, base: typeof fetch = (...a) => fetch(...a)): typeof fetch {
  return async (input, init) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    try {
      return await base(input, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };
}

export interface Connection {
  /** Server address, no trailing slash. */
  url: string;
  /** This device's token. Lives in secure storage, never in the database or an export. */
  token: string;
  userName: string;
  deviceId: string;
}

/**
 * Runs one API call and returns its data, or throws a SyncError the screens can show as written: the server's own
 * message when it sent one, `offline` when nothing answered, `server_error` when something else did (a proxy's error page).
 */
export async function call<T>(run: () => Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  let out;
  try {
    out = await run();
  } catch (e) {
    // The server answered, but not with JSON (a web page, another service): the address is wrong, not the network.
    if (e instanceof SyntaxError) throw new SyncError('not_a_server', 'That address answered, but it is not a Fitness server.');
    throw new SyncError('offline', 'Cannot reach the server. Check the address and your connection.');
  }
  const { data, error, response } = out;
  if (response.ok && data !== undefined) return data;
  const body = error as { error?: string; message?: string } | undefined;
  if (body && typeof body.error === 'string') throw new SyncError(body.error, body.message ?? body.error, response.status);
  if (response.ok) throw new SyncError('not_a_server', 'That address answered, but it is not a Fitness server.', response.status);
  throw new SyncError('server_error', `The server answered with an error (${response.status}).`, response.status);
}

/** The real transport: HTTP to the server in `conn`, speaking the app's schema version. */
export function httpTransport(conn: Connection, schemaVersion: number, fetchImpl: typeof fetch = withTimeout(REQUEST_TIMEOUT_MS)): Transport {
  const client = createApiClient(conn.url, conn.token, fetchImpl);
  return {
    push: (records) => call(() => client.POST('/api/sync/push', { body: { schema_version: schemaVersion, records } })),
    pull: (since, limit) => call(() => client.GET('/api/sync/pull', { params: { query: { since, limit, schema_version: schemaVersion } } })),
  };
}
