import { useCallback, useEffect, useState } from 'react';
import { call, client, type ApiProblem, type Login } from '../api';
import { ago } from '../format';

type Device = { id: string; name: string; last_seen_at: number; last_sync_at: number; current: boolean };

/** Your own signed-in phones and browsers. Revoking one signs it out at once. */
export function Account({ login, onExpired }: { login: Login; onExpired: () => void }) {
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const c = client(login.token);

  const load = useCallback(async () => {
    try {
      setDevices(await call(() => client(login.token).GET('/api/devices')));
    } catch (e) {
      if ((e as ApiProblem).status === 401) return onExpired();
      setError((e as Error).message);
    }
  }, [login.token, onExpired]);
  useEffect(() => void load(), [load]);

  const revoke = async (d: Device) => {
    if (!confirm(`Sign out ${d.name}? It will need the password again.`)) return;
    try {
      await c.DELETE('/api/devices/{id}', { params: { path: { id: d.id } } });
      if (d.current) return onExpired();
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="card stack">
      <h2 style={{ margin: 0 }}>Your devices</h2>
      <p className="muted">Phones and browsers signed in as {login.user.name}. Sign one out here if it is lost.</p>
      {error ? <p className="error">{error}</p> : null}
      <table>
        <thead><tr><th>Device</th><th>Last used</th><th>Last synced</th><th /></tr></thead>
        <tbody>
          {(devices ?? []).map((d) => (
            <tr key={d.id}>
              <td>{d.name}{d.current ? <span className="chip" style={{ marginLeft: 8 }}>this browser</span> : null}</td>
              <td>{ago(d.last_seen_at, Date.now())}</td>
              <td>{d.last_sync_at ? ago(d.last_sync_at, Date.now()) : '–'}</td>
              <td className="num"><button className="danger" onClick={() => void revoke(d)}>Sign out</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
