import { useCallback, useEffect, useState } from 'react';
import { call, clearLogin, client, loadLibrary, loadLogin, loadModel, pushRecords, saveLogin, type ApiProblem, type Library, type Login } from './api';
import { AuthScreen } from './pages/Auth';
import { Account } from './pages/Account';
import { History } from './pages/History';
import { People } from './pages/People';
import { leaveOk, Programs } from './pages/Programs';
import { Streaks } from './pages/Streaks';
import type { Model } from './model';

const route = () => (location.hash.replace(/^#\/?/, '') || 'history').split('/')[0]!;

export function App() {
  const [login, setLogin] = useState<Login | null>(loadLogin);
  const [page, setPage] = useState(route);
  useEffect(() => {
    const on = () => setPage(route());
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);

  const signedIn = (l: Login) => {
    saveLogin(l);
    setLogin(l);
    if (location.pathname !== '/') history.replaceState(null, '', '/#/history'); // leave an /invite/<token> address
  };
  const signOut = useCallback(async () => {
    if (login) await client(login.token).POST('/api/logout').catch(() => undefined);
    clearLogin();
    setLogin(null);
  }, [login]);

  if (!login) return <AuthScreen onSignedIn={signedIn} />;
  return <Signed login={login} page={page} signOut={signOut} onExpired={() => { clearLogin(); setLogin(null); }} />;
}

function Signed({ login, page, signOut, onExpired }: { login: Login; page: string; signOut: () => void; onExpired: () => void }) {
  const [model, setModel] = useState<Model | null>(null);
  const [library, setLibrary] = useState<Library | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [m, n] = await Promise.all([loadModel(login.token), loadLibrary(login.token)]);
      setModel(m);
      setLibrary(n);
    } catch (e) {
      if ((e as ApiProblem).status === 401) return onExpired();
      setError((e as Error).message);
    }
  }, [login.token, onExpired]);
  useEffect(() => void load(), [load]);

  const tabs: [string, string][] = [['history', 'History'], ['streaks', 'Streaks'], ['programs', 'Programs'], ['account', 'Account'], ...(login.user.is_admin ? ([['people', 'People']] as [string, string][]) : [])];
  const active = tabs.some(([id]) => id === page) ? page : 'history';

  return (
    <div className="shell">
      <div className="top">
        <span className="brand"><img src="/icon.svg" alt="" />Kaizen</span>
        <nav className="nav">
          {tabs.map(([id, label]) => (
            <a key={id} href={`#/${id}`} className={id === active ? 'on' : ''} onClick={(e) => id !== active && !leaveOk() && e.preventDefault()}>{label}</a>
          ))}
        </nav>
        <span className="muted">{login.user.name}</span>
        <button className="secondary" onClick={() => leaveOk() && signOut()}>Sign out</button>
      </div>
      {error ? (
        <div className="card stack">
          <p className="error">{error}</p>
          <div><button onClick={load}>Try again</button></div>
        </div>
      ) : active === 'account' ? (
        <Account login={login} onExpired={onExpired} />
      ) : active === 'people' && login.user.is_admin ? (
        <People login={login} onExpired={onExpired} />
      ) : !model || !library ? (
        <p className="muted">Loading…</p>
      ) : active === 'streaks' ? (
        <Streaks model={model} names={library.names} />
      ) : active === 'programs' ? (
        <Programs
          records={model.records}
          library={library}
          units={model.units}
          push={async (rows) => {
            await pushRecords(login.token, rows);
            setModel(await loadModel(login.token));
          }}
        />
      ) : (
        <History model={model} names={library.names} />
      )}
    </div>
  );
}

export { call };
