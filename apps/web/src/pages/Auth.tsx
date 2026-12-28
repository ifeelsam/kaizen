import { useEffect, useState } from 'react';
import { call, client, type Login } from '../api';

type Mode = 'login' | 'setup' | 'invite';

/** "Sam invited you to Kaizen": the server writes it into the page for the link preview (server/internal/web). */
const invitedBy = () => document.querySelector<HTMLMetaElement>('meta[property="og:title"]')?.content ?? 'You are invited';

/** First-run setup, sign in, or joining with an invite link (/invite/<token>). */
export function AuthScreen({ onSignedIn }: { onSignedIn: (l: Login) => void }) {
  const inviteToken = /^\/invite\/([^/?#]+)/.exec(location.pathname)?.[1] ?? null;
  const [mode, setMode] = useState<Mode | null>(inviteToken ? 'invite' : null);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (inviteToken) return;
    call(() => client().GET('/api/setup'))
      .then((s) => setMode(s.needs_setup ? 'setup' : 'login'))
      .catch((e: Error) => setError(e.message));
  }, [inviteToken]);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const body = { name, password, device_name: 'Web dashboard' };
      const c = client();
      const s = await call(() => (mode === 'setup' ? c.POST('/api/setup', { body }) : mode === 'invite' ? c.POST('/api/invites/accept', { body: { ...body, invite_token: inviteToken! } }) : c.POST('/api/login', { body })));
      onSignedIn({ token: s.token, user: s.user });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!mode) return <div className="auth">{error ? <p className="error">{error}</p> : <p className="muted">Loading…</p>}</div>;
  const title = mode === 'setup' ? 'Set up your server' : mode === 'invite' ? invitedBy() : 'Sign in';
  const sub = mode === 'setup' ? 'Create the admin account. You can invite family and friends afterwards.' : mode === 'invite' ? 'Your spot is ready. Pick a name and a password to join.' : 'Use the name and password from the app.';
  return (
    <form className="auth card stack" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      {mode === 'invite' ? <img className="ticket" src="/og-invite.jpg" alt="" /> : <span className="brand"><img src="/icon.svg" alt="" />Kaizen</span>}
      <div><h1>{title}</h1><p>{sub}</p></div>
      <label>{mode === 'login' ? 'Name' : 'Pick a name'}<input value={name} onChange={(e) => setName(e.target.value)} autoComplete="username" autoCapitalize="none" /></label>
      <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} placeholder={mode === 'login' ? '' : 'At least 8 characters'} /></label>
      {error ? <p className="error">{error}</p> : null}
      <button type="submit" disabled={busy || !name.trim() || password.length < 8}>{busy ? 'Working…' : mode === 'setup' ? 'Create account' : mode === 'invite' ? 'Join' : 'Sign in'}</button>
    </form>
  );
}
