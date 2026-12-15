// The TypeScript client for api/openapi.yaml. `schema.gen.ts` is generated (`pnpm --filter @fitness/api generate`): never edit it.
import createClient from 'openapi-fetch';
import type { components, paths } from './schema.gen';

export type { components, paths };
export type SyncRecord = components['schemas']['SyncRecord'];
export type SyncTable = components['schemas']['SyncTable'];
export type PushResult = components['schemas']['PushResult'];
export type PullResult = components['schemas']['PullResult'];
export type Session = components['schemas']['Session'];
export type ApiError = components['schemas']['Error'];

/** A client for one server. `token` is sent as a bearer token when set. */
export function createApiClient(baseUrl: string, token?: string, fetchImpl?: typeof fetch) {
  return createClient<paths>({
    baseUrl,
    fetch: fetchImpl,
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
}
