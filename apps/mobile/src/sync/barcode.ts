import { createApiClient } from '@fitness/api';
import { call, REQUEST_TIMEOUT_MS, withTimeout, type Connection } from './http';
import { SyncError } from './types';

export interface BarcodeProduct {
  code: string;
  name: string;
  brand?: string;
  kcal100: number;
  protein100: number;
  carbs100: number;
  fat100: number;
  /** Weight of one serving, when the package says. */
  servingGrams?: number;
}

export type BarcodeResult = { found: true; product: BarcodeProduct } | { found: false };

/**
 * Asks the server for a packaged food by its barcode (the server asks Open Food Facts and remembers the answer, so the phone
 * never calls a third party). A product that is not there is `found: false`; everything else wrong is a SyncError with a message to show.
 */
export async function lookupBarcode(conn: Connection, code: string, fetchImpl: typeof fetch = withTimeout(REQUEST_TIMEOUT_MS)): Promise<BarcodeResult> {
  if (!/^\d{8,14}$/.test(code)) throw new SyncError('bad_code', 'That does not look like a barcode.');
  const client = createApiClient(conn.url, conn.token, fetchImpl);
  try {
    const product = await call(() => client.GET('/api/catalog/barcodes/{code}', { params: { path: { code } } }));
    return { found: true, product };
  } catch (e) {
    if (e instanceof SyncError && e.code === 'not_found') return { found: false };
    throw e;
  }
}
