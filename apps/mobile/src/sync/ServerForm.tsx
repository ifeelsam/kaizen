import Constants from 'expo-constants';
import { useState } from 'react';
import { Alert, Platform, TextInput, View, type TextInputProps } from 'react-native';
import { useAppState } from '../state';
import { color, font } from '../theme';
import { Cta } from '../onboarding/ui';
import { Button } from '../ui/Button';
import { useScrollIntoViewOnFocus } from '../ui/Keyboard';
import { Segmented } from '../ui/Segmented';
import { T } from '../ui/Text';
import { probeServer, signIn, type ServerInfo } from './account';
import { connectToServer, runServerSync } from './runtime';
import { getSyncStatus } from './status';
import { SyncError } from './types';
import { checkServerUrl, isHomeNetworkAddress, LOCAL_NETWORK_HINT, usesPlainHttp } from './url';

function Field(props: TextInputProps & { label: string; dm?: boolean }) {
  const { label, dm, ...rest } = props;
  const focus = useScrollIntoViewOnFocus();
  return (
    <View style={{ gap: 6 }}>
      <T v="label" style={dm ? DM.label : null}>{label}</T>
      <TextInput
        ref={focus.ref}
        onFocus={focus.onFocus}
        accessibilityLabel={label}
        placeholderTextColor={color.muted}
        autoCapitalize="none"
        autoCorrect={false}
        style={{ height: 52, borderRadius: 20, backgroundColor: color.surface2, paddingHorizontal: 16, color: color.text, fontFamily: font.medium, fontSize: 16, ...(dm ? DM.field : null) }}
        {...rest}
      />
    </View>
  );
}

type Mode = 'login' | 'invite';

/** What differs on the onboarding sheet, which has its own font and colours. */
const DM = {
  label: { fontFamily: 'DMSans_400Regular', fontSize: 13, color: '#AAA9AE' },
  field: { fontFamily: 'DMSans_700Bold', borderRadius: 16, backgroundColor: '#242427' },
  text: { fontFamily: 'DMSans_400Regular', fontSize: 14 },
} as const;

/**
 * Connect this phone to a server: address, then create the first admin, sign in or join with an invite.
 * `onConnected` runs once the first sync has finished, so the caller can rely on the data being here.
 */
export function ServerForm({ onConnected, initialUrl = '', look = 'app' }: { onConnected: () => void; initialUrl?: string; look?: 'app' | 'onboarding' }) {
  const dm = look === 'onboarding';
  const Go = dm ? Cta : Button;
  const { app } = useAppState();
  const [address, setAddress] = useState(initialUrl);
  const [url, setUrl] = useState<string | null>(null);
  const [info, setInfo] = useState<ServerInfo | null>(null);
  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [invite, setInvite] = useState('');
  const [busy, setBusy] = useState<'check' | 'connect' | 'retry' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsRetry, setNeedsRetry] = useState(false);

  const confirmPlainHttp = () =>
    new Promise<boolean>((resolve) =>
      Alert.alert(
        'This address is not encrypted',
        'It starts with http, so your password and your data cross the network as plain text. That is fine on your own home network or on Tailscale, where nobody else can see it. Only continue if that is where this server is.',
        [{ text: 'Cancel', style: 'cancel', onPress: () => resolve(false) }, { text: 'Continue', onPress: () => resolve(true) }],
        { cancelable: true, onDismiss: () => resolve(false) },
      ),
    );

  const fail = (e: unknown, at?: string) => {
    const hint = e instanceof SyncError && e.code === 'offline' && at && isHomeNetworkAddress(at) ? LOCAL_NETWORK_HINT : '';
    setError((e instanceof SyncError ? e.message : e instanceof Error ? e.message : 'Something went wrong.') + hint);
  };

  const check = async () => {
    setError(null);
    const r = checkServerUrl(address);
    if (!r.ok) return setError(r.reason);
    if (usesPlainHttp(r.url) && !(await confirmPlainHttp())) return;
    setBusy('check');
    try {
      setInfo(await probeServer(r.url));
      setUrl(r.url);
      setAddress(r.url);
    } catch (e) {
      setInfo(null);
      fail(e, r.url);
    } finally {
      setBusy(null);
    }
  };

  const connect = async () => {
    if (!url || !info) return;
    setError(null);
    setBusy('connect');
    try {
      const who = { name, password, deviceName: Constants.deviceName ?? (Platform.OS === 'ios' ? 'iPhone' : 'Android phone') };
      const conn = await signIn(url, info.needsSetup ? { ...who, mode: 'setup' } : mode === 'invite' ? { ...who, mode: 'invite', invite } : { ...who, mode: 'login' });
      await connectToServer(app, conn);
      onConnected();
    } catch (e) {
      // Signed in but the first sync did not finish (no signal, say): the account is saved, so offer to try again.
      if (getSyncStatus().state !== 'off') setNeedsRetry(true);
      fail(e, url);
    } finally {
      setBusy(null);
    }
  };

  const retry = async () => {
    setError(null);
    setBusy('retry');
    await runServerSync(app);
    const s = getSyncStatus();
    setBusy(null);
    if (s.state === 'error' && s.error) return setError(s.error.message);
    setNeedsRetry(false);
    onConnected();
  };

  if (needsRetry) {
    return (
      <View style={{ gap: 12 }}>
        <T v="body" style={dm ? DM.text : null}>You are signed in, but the first sync did not finish.</T>
        {error ? <T v="muted" style={[{ color: color.danger }, dm ? DM.text : null]}>{error}</T> : null}
        <Go label={busy === 'retry' ? 'Syncing…' : 'Try again'} onPress={retry} disabled={busy !== null} />
      </View>
    );
  }

  const ready = name.trim().length > 0 && password.length >= 8 && (info?.needsSetup || mode === 'login' || invite.trim().length > 0);

  return (
    <View style={{ gap: 14 }}>
      <Field dm={dm} label="Server address" value={address} onChangeText={(t) => { setAddress(t); setInfo(null); setUrl(null); }} placeholder="https://fit.example.com" keyboardType="url" returnKeyType="go" onSubmitEditing={check} />
      {!info ? <Go label={busy === 'check' ? 'Checking…' : 'Check server'} onPress={check}{...(dm ? null : { kind: 'secondary' as const })} disabled={busy !== null || address.trim() === ''} /> : null}

      {info ? (
        <>
          <T v="body" style={dm ? DM.text : null}>{info.needsSetup ? 'This server is new. Create the admin account; you can invite others later.' : 'Sign in to your account, or join with an invite from the admin.'}</T>
          {!info.needsSetup ? (
            <Segmented label="How to connect" value={mode} onChange={setMode} options={[{ value: 'login', label: 'Sign in' }, { value: 'invite', label: 'Join with invite' }]} />
          ) : null}
          {!info.needsSetup && mode === 'invite' ? <Field dm={dm} label="Invite link or code" value={invite} onChangeText={setInvite} /> : null}
          <Field dm={dm} label={mode === 'invite' || info.needsSetup ? 'Pick a name' : 'Name'} value={name} onChangeText={setName} textContentType="username" autoComplete="username" />
          <Field dm={dm} label="Password" value={password} onChangeText={setPassword} returnKeyType="go" onSubmitEditing={() => ready && busy === null && void connect()} secureTextEntry textContentType={info.needsSetup || mode === 'invite' ? 'newPassword' : 'password'} autoComplete={info.needsSetup || mode === 'invite' ? 'new-password' : 'current-password'} placeholder="At least 8 characters" />
          <Go label={busy === 'connect' ? 'Connecting…' : info.needsSetup ? 'Create account and connect' : mode === 'invite' ? 'Join and connect' : 'Sign in'} onPress={connect} disabled={!ready || busy !== null} />
        </>
      ) : null}
      {error ? <T v="muted" style={[{ color: color.danger }, dm ? DM.text : null]}>{error}</T> : null}
    </View>
  );
}
