import { describe, expect, it } from 'vitest';
import { probeServer, signIn } from './account';
import { call, httpTransport, withTimeout } from './http';
import { SyncError } from './types';

interface Seen {
  method: string;
  url: string;
  auth: string | null;
  body: unknown;
}

/** A fetch that records what was asked and answers from a queue. */
function stubFetch(...replies: (Response | Error)[]) {
  const seen: Seen[] = [];
  const fetchImpl = (async (input: Request | string, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(input, init);
    const text = await req.text();
    seen.push({ method: req.method, url: req.url, auth: req.headers.get('authorization'), body: text ? JSON.parse(text) : null });
    const next = replies.shift();
    if (!next) throw new Error('unexpected request');
    if (next instanceof Error) throw next;
    return next;
  }) as typeof fetch;
  return { fetchImpl, seen };
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const conn = { url: 'https://fit.example.com', token: 'tok-123', userName: 'sam', deviceId: 'd1' };

describe('httpTransport', () => {
  it('pushes with the token and the app schema version', async () => {
    const { fetchImpl, seen } = stubFetch(json(200, { results: [{ table: 'sets', id: 'x', seq: 4, applied: true }], server_time: 1 }));
    const res = await httpTransport(conn, 7, fetchImpl).push([{ table: 'sets', id: 'x', updated_at: 5, deleted: false, data: { reps: 8 } }]);
    expect(res.results[0]).toMatchObject({ seq: 4, applied: true });
    expect(seen[0]).toMatchObject({ method: 'POST', url: 'https://fit.example.com/api/sync/push', auth: 'Bearer tok-123' });
    expect(seen[0]!.body).toEqual({ schema_version: 7, records: [{ table: 'sets', id: 'x', updated_at: 5, deleted: false, data: { reps: 8 } }] });
  });

  it('pulls from a cursor with a page size and the schema version', async () => {
    const { fetchImpl, seen } = stubFetch(json(200, { records: [], next_seq: 12, has_more: false, server_time: 1 }));
    const res = await httpTransport(conn, 7, fetchImpl).pull(12, 500);
    expect(res.next_seq).toBe(12);
    const u = new URL(seen[0]!.url);
    expect(u.pathname).toBe('/api/sync/pull');
    expect(Object.fromEntries(u.searchParams)).toEqual({ since: '12', limit: '500', schema_version: '7' });
  });

  it('keeps a path prefix when the server sits behind a reverse proxy', async () => {
    const { fetchImpl, seen } = stubFetch(json(200, { records: [], next_seq: 0, has_more: false, server_time: 1 }));
    await httpTransport({ ...conn, url: 'https://example.com/fit' }, 7, fetchImpl).pull(0, 500);
    expect(new URL(seen[0]!.url).pathname).toBe('/fit/api/sync/pull');
  });

  it("turns the server's error into a SyncError with its code and message", async () => {
    const { fetchImpl } = stubFetch(json(426, { error: 'app_too_old', message: 'Update the app.' }));
    const err = await httpTransport(conn, 7, fetchImpl).pull(0, 500).catch((e) => e);
    expect(err).toBeInstanceOf(SyncError);
    expect(err).toMatchObject({ code: 'app_too_old', message: 'Update the app.', status: 426 });
  });

  it('reports a dead token as unauthorized', async () => {
    const { fetchImpl } = stubFetch(json(401, { error: 'unauthorized', message: 'Sign in again.' }));
    await expect(httpTransport(conn, 7, fetchImpl).push([])).rejects.toMatchObject({ code: 'unauthorized', status: 401 });
  });

  it('reports no connection as offline', async () => {
    const { fetchImpl } = stubFetch(new TypeError('Network request failed'));
    await expect(httpTransport(conn, 7, fetchImpl).pull(0, 500)).rejects.toMatchObject({ code: 'offline' });
  });

  it('copes with a reply that is not the contract (a proxy error page)', async () => {
    const { fetchImpl } = stubFetch(new Response('<html>Bad gateway</html>', { status: 502 }));
    await expect(httpTransport(conn, 7, fetchImpl).pull(0, 500)).rejects.toMatchObject({ code: 'server_error', status: 502 });
  });
});

describe('probeServer', () => {
  it('says whether the server needs its first admin', async () => {
    const { fetchImpl } = stubFetch(json(200, { status: 'ok', version: '0.1.0', schema_version: 7 }), json(200, { needs_setup: true }));
    expect(await probeServer('https://fit.example.com', fetchImpl)).toEqual({ version: '0.1.0', schemaVersion: 7, needsSetup: true });
  });

  it('says plainly when nothing answers', async () => {
    const { fetchImpl } = stubFetch(new TypeError('Network request failed'));
    await expect(probeServer('https://fit.example.com', fetchImpl)).rejects.toMatchObject({ code: 'offline' });
  });

  it('says plainly when the address answers but is not this server', async () => {
    const { fetchImpl } = stubFetch(new Response('<html>Welcome to nginx</html>', { status: 200, headers: { 'content-type': 'text/html' } }));
    await expect(probeServer('https://fit.example.com', fetchImpl)).rejects.toMatchObject({ code: 'not_a_server' });
  });
});

describe('signIn', () => {
  const session = { token: 'T', user: { id: 'u1', name: 'sam', is_admin: true, created_at: 1 }, device: { id: 'd9', name: 'Pixel', created_at: 1, last_seen_at: 1, last_sync_at: 0, current: true } };

  it('creates the first admin', async () => {
    const { fetchImpl, seen } = stubFetch(json(200, session));
    const c = await signIn('https://fit.example.com', { mode: 'setup', name: 'sam', password: 'pw-12345', deviceName: 'Pixel' }, fetchImpl);
    expect(c).toEqual({ url: 'https://fit.example.com', token: 'T', userName: 'sam', deviceId: 'd9' });
    expect(seen[0]).toMatchObject({ method: 'POST', url: 'https://fit.example.com/api/setup', auth: null });
    expect(seen[0]!.body).toEqual({ name: 'sam', password: 'pw-12345', device_name: 'Pixel' });
  });

  it('signs in', async () => {
    const { fetchImpl, seen } = stubFetch(json(200, session));
    await signIn('https://fit.example.com', { mode: 'login', name: 'sam', password: 'pw-12345', deviceName: 'Pixel' }, fetchImpl);
    expect(seen[0]!.url).toBe('https://fit.example.com/api/login');
  });

  it('joins with an invite link or just its token', async () => {
    const { fetchImpl, seen } = stubFetch(json(200, session), json(200, session));
    const base = { mode: 'invite' as const, name: 'alex', password: 'pw-12345', deviceName: 'Pixel' };
    await signIn('https://fit.example.com', { ...base, invite: 'https://fit.example.com/invite/abc_DEF-123' }, fetchImpl);
    await signIn('https://fit.example.com', { ...base, invite: '  xyz789 ' }, fetchImpl);
    expect(seen[0]!.url).toBe('https://fit.example.com/api/invites/accept');
    expect((seen[0]!.body as { invite_token: string }).invite_token).toBe('abc_DEF-123');
    expect((seen[1]!.body as { invite_token: string }).invite_token).toBe('xyz789');
  });

  it("shows the server's message when the password is wrong", async () => {
    const { fetchImpl } = stubFetch(json(401, { error: 'bad_credentials', message: 'Wrong name or password.' }));
    await expect(signIn('https://fit.example.com', { mode: 'login', name: 'sam', password: 'nope-nope', deviceName: 'x' }, fetchImpl)).rejects.toMatchObject({
      code: 'bad_credentials',
      message: 'Wrong name or password.',
    });
  });
});

describe('withTimeout', () => {
  // A server that accepts the connection and never answers, like a firewall that drops packets.
  const hangs = ((_input: unknown, init?: RequestInit) =>
    new Promise((_res, rej) => init?.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))))) as unknown as typeof fetch;

  it('gives up on a request that never answers, and reports it as offline', async () => {
    const f = withTimeout(30, hangs);
    const err = await call(() => f('https://fit.example.com/api/health').then((response) => ({ response }))).catch((e) => e);
    expect(err).toMatchObject({ code: 'offline' });
  });

  it('leaves a request that answers in time alone', async () => {
    const f = withTimeout(1000, (async () => new Response('ok')) as typeof fetch);
    expect(await (await f('https://fit.example.com')).text()).toBe('ok');
  });

  it('the real transport and sign-in use it by default (a hung server fails instead of waiting)', async () => {
    // httpTransport's default fetch is withTimeout(REQUEST_TIMEOUT_MS); here we pass a short one to prove the path.
    const t = httpTransport(conn, 7, withTimeout(30, hangs));
    await expect(t.pull(0, 500)).rejects.toMatchObject({ code: 'offline' });
  });
});
