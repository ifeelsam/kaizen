import { useCallback, useEffect, useState } from 'react';
import { call, client, type ApiProblem, type Login } from '../api';
import { ago } from '../format';

type Member = { id: string; name: string; is_admin: boolean; last_sync_at?: number };
type Invite = { id: string; created_at: number; expires_at: number };

/** Admin only: who is on this server, and invites. Shows when each member last synced, never what they logged. */
export function People({ login, onExpired }: { login: Login; onExpired: () => void }) {
  const [users, setUsers] = useState<Member[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [fresh, setFresh] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const c = client(login.token);
    try {
      const [u, i] = await Promise.all([call(() => c.GET('/api/users')), call(() => c.GET('/api/invites'))]);
      setUsers(u);
      setInvites(i);
    } catch (e) {
      if ((e as ApiProblem).status === 401) return onExpired();
      setError((e as Error).message);
    }
  }, [login.token, onExpired]);
  useEffect(() => void load(), [load]);

  const act = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const c = client(login.token);

  return (
    <div className="stack" style={{ gap: 16 }}>
      {error ? <p className="error">{error}</p> : null}
      <div className="card stack">
        <h2 style={{ margin: 0 }}>Members</h2>
        <table>
          <thead><tr><th>Name</th><th>Role</th><th>Last synced</th><th /></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.name}</td>
                <td>{u.is_admin ? 'Admin' : 'Member'}</td>
                <td>{u.last_sync_at ? ago(u.last_sync_at, Date.now()) : 'never'}</td>
                <td className="num">
                  {u.id === login.user.id ? null : (
                    <button className="danger" onClick={() => confirm(`Remove ${u.name}? Their data on this server is deleted and their phones are signed out.`) && void act(() => c.DELETE('/api/users/{id}', { params: { path: { id: u.id } } }))}>Remove</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card stack">
        <div className="row between">
          <h2 style={{ margin: 0 }}>Invites</h2>
          <button onClick={() => void act(async () => setFresh((await call(() => c.POST('/api/invites'))).url))}>Make an invite link</button>
        </div>
        <p className="muted">A link works once and expires after 7 days.</p>
        {fresh ? (
          <div className="stack">
            <div className="copy">{new URL(fresh, location.origin).href}</div>
            <div className="row"><button className="secondary" onClick={() => void navigator.clipboard?.writeText(new URL(fresh, location.origin).href)}>Copy</button><span className="muted">Shown once. Send it to the person.</span></div>
          </div>
        ) : null}
        {invites.length > 0 ? (
          <table>
            <thead><tr><th>Made</th><th>Expires</th><th /></tr></thead>
            <tbody>
              {invites.map((i) => (
                <tr key={i.id}>
                  <td>{ago(i.created_at, Date.now())}</td>
                  <td>{new Date(i.expires_at).toLocaleDateString()}</td>
                  <td className="num"><button className="danger" onClick={() => void act(() => c.DELETE('/api/invites/{id}', { params: { path: { id: i.id } } }))}>Cancel</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </div>
    </div>
  );
}
