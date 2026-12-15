import { createApiClient } from '@fitness/api';
import { call, REQUEST_TIMEOUT_MS, withTimeout, type Connection } from './http';
import { SyncError } from './types';

export interface ServerInfo {
  version: string;
  schemaVersion: number;
  /** True on a brand new server: the first person to connect creates the admin. */
  needsSetup: boolean;
}

/** Checks that an address is a Fitness server and whether it still needs its first admin. */
export async function probeServer(url: string, fetchImpl: typeof fetch = withTimeout(REQUEST_TIMEOUT_MS)): Promise<ServerInfo> {
  const client = createApiClient(url, undefined, fetchImpl);
  let health;
  try {
    health = await call(() => client.GET('/api/health'));
  } catch (e) {
    // A web page or another service on that address is not a server of ours.
    if (e instanceof SyncError && e.code === 'server_error' && e.status === 404) throw new SyncError('not_a_server', 'That address answered, but it is not a Fitness server.', 404);
    throw e;
  }
  const setup = await call(() => client.GET('/api/setup'));
  return { version: health.version, schemaVersion: health.schema_version, needsSetup: setup.needs_setup };
}

interface Who {
  name: string;
  password: string;
  deviceName: string;
}
export type SignInRequest = (Who & { mode: 'setup' }) | (Who & { mode: 'login' }) | (Who & { mode: 'invite'; invite: string });

/** An invite can be pasted as the whole link or just its token. */
export const inviteToken = (pasted: string) => pasted.trim().replace(/^.*\/invite\//, '').replace(/[/?#].*$/, '');

/** Creates the first admin, signs in, or joins with an invite. Returns the connection to save; nothing is saved here. */
export async function signIn(url: string, req: SignInRequest, fetchImpl: typeof fetch = withTimeout(REQUEST_TIMEOUT_MS)): Promise<Connection> {
  const client = createApiClient(url, undefined, fetchImpl);
  const creds = { name: req.name.trim(), password: req.password, device_name: req.deviceName };
  const session = await call(() => {
    if (req.mode === 'setup') return client.POST('/api/setup', { body: creds });
    if (req.mode === 'login') return client.POST('/api/login', { body: creds });
    return client.POST('/api/invites/accept', { body: { ...creds, invite_token: inviteToken(req.invite) } });
  });
  return { url, token: session.token, userName: session.user.name, deviceId: session.device.id };
}

/** Signs this phone out on the server. Failing (offline) is fine: the person can revoke it from the dashboard. */
export async function signOutRemote(conn: Connection, fetchImpl: typeof fetch = withTimeout(REQUEST_TIMEOUT_MS)): Promise<void> {
  try {
    await createApiClient(conn.url, conn.token, fetchImpl).POST('/api/logout');
  } catch {
    // best effort
  }
}
