import { describe, expect, it } from 'vitest';
import { lookupBarcode } from './barcode';
import { SyncError } from './types';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const conn = { url: 'https://fit.example.com', token: 'tok-123', userName: 'sam', deviceId: 'd1' };
const product = { code: '5000168001001', name: 'Digestive biscuits', brand: "McVitie's", kcal100: 471.4, protein100: 6.8, carbs100: 62, fat100: 20, servingGrams: 15 };

function stub(...replies: (Response | Error)[]) {
  const seen: { url: string; auth: string | null }[] = [];
  const fetchImpl = (async (input: Request | string, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(input, init);
    seen.push({ url: req.url, auth: req.headers.get('authorization') });
    const next = replies.shift();
    if (!next) throw new Error('unexpected request');
    if (next instanceof Error) throw next;
    return next;
  }) as typeof fetch;
  return { fetchImpl, seen };
}

describe('lookupBarcode', () => {
  it('asks the server, with the token, and returns the product', async () => {
    const { fetchImpl, seen } = stub(json(200, product));
    const r = await lookupBarcode(conn, '5000168001001', fetchImpl);
    expect(r).toEqual({ found: true, product });
    expect(seen).toEqual([{ url: 'https://fit.example.com/api/catalog/barcodes/5000168001001', auth: 'Bearer tok-123' }]);
  });

  it('says not found (not an error) when the product is not in the database', async () => {
    const { fetchImpl } = stub(json(404, { error: 'not_found', message: 'That product is not in the food database, or it lists no calories.' }));
    expect(await lookupBarcode(conn, '12345670', fetchImpl)).toEqual({ found: false });
  });

  it('a 404 that is not from our server is an error, not a missing product', async () => {
    const { fetchImpl } = stub(new Response('<html>nginx 404</html>', { status: 404 }));
    await expect(lookupBarcode(conn, '12345670', fetchImpl)).rejects.toMatchObject({ code: 'server_error', status: 404 });
  });

  it("passes on the server's own words when the product database is down", async () => {
    const { fetchImpl } = stub(json(502, { error: 'upstream', message: 'The product database could not be reached. Try again, or search for the food by name.' }));
    const e = await lookupBarcode(conn, '5000168001001', fetchImpl).catch((x) => x);
    expect(e).toBeInstanceOf(SyncError);
    expect(e).toMatchObject({ code: 'upstream', message: 'The product database could not be reached. Try again, or search for the food by name.' });
  });

  it('reports offline when nothing answers', async () => {
    const { fetchImpl } = stub(new TypeError('Network request failed'));
    await expect(lookupBarcode(conn, '5000168001001', fetchImpl)).rejects.toMatchObject({ code: 'offline' });
  });

  it('only sends digits, so a code cannot change the address it is sent to', async () => {
    const { fetchImpl, seen } = stub();
    await expect(lookupBarcode(conn, '../api/logout', fetchImpl)).rejects.toMatchObject({ code: 'bad_code' });
    await expect(lookupBarcode(conn, '1234567', fetchImpl)).rejects.toMatchObject({ code: 'bad_code' });
    expect(seen).toEqual([]);
  });
});
