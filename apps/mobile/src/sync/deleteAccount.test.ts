import { describe, expect, it } from 'vitest';
import { deleteAccountRemote } from './account';
import { SyncError } from './types';

const conn = { url: 'https://fit.example.com', token: 'tok-123', userName: 'sam', deviceId: 'd1' };
const reply = (r: Response | Error) => {
  const seen: { method: string; url: string; auth: string | null }[] = [];
  const fetchImpl = (async (input: Request | string, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(input, init);
    seen.push({ method: req.method, url: req.url, auth: req.headers.get('authorization') });
    if (r instanceof Error) throw r;
    return r;
  }) as typeof fetch;
  return { fetchImpl, seen };
};
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('deleteAccountRemote', () => {
  it('sends DELETE /api/me with this phone\'s token, and a 204 is success', async () => {
    const { fetchImpl, seen } = reply(new Response(null, { status: 204 }));
    await expect(deleteAccountRemote(conn, fetchImpl)).resolves.toBeUndefined();
    expect(seen).toEqual([{ method: 'DELETE', url: 'https://fit.example.com/api/me', auth: 'Bearer tok-123' }]);
  });
  it('shows the server\'s own words when it refuses (the only admin)', async () => {
    const { fetchImpl } = reply(json(409, { error: 'last_admin', message: 'You are the only admin. Remove the other members first.' }));
    await expect(deleteAccountRemote(conn, fetchImpl)).rejects.toMatchObject({ code: 'last_admin', message: 'You are the only admin. Remove the other members first.', status: 409 });
  });
  it('is an error, not a quiet success, when the server cannot be reached: nothing was deleted', async () => {
    const { fetchImpl } = reply(new TypeError('network'));
    await expect(deleteAccountRemote(conn, fetchImpl)).rejects.toMatchObject({ code: 'offline' });
  });
  it('is an error on a proxy page or a 500', async () => {
    const { fetchImpl } = reply(new Response('<html>bad gateway</html>', { status: 502 }));
    await expect(deleteAccountRemote(conn, fetchImpl)).rejects.toBeInstanceOf(SyncError);
  });
  it('a phone the server already signed out cannot prove who it is', async () => {
    const { fetchImpl } = reply(json(401, { error: 'unauthorized', message: 'Sign in again.' }));
    await expect(deleteAccountRemote(conn, fetchImpl)).rejects.toMatchObject({ status: 401 });
  });
});
