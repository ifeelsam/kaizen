import { localDate, type Goal } from '@fitness/stats';
import Constants from 'expo-constants';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, BackHandler, Linking, Platform, TextInput, View, type TextInputProps } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import goalGain from '../../assets/onboarding/goal-gain.webp';
import goalLose from '../../assets/onboarding/goal-lose.webp';
import goalMaintain from '../../assets/onboarding/goal-maintain.webp';
import { eraseAllData } from '../settings/erase';
import { useAppState } from '../state';
import { probeServer, signIn, signOutRemote } from '../sync/account';
import { agoText, hostOf } from '../sync/format';
import { httpTransport, type Connection } from '../sync/http';
import { groupOf, keepPlan, localSummary, previewServer, type Found, type Group, type Summary } from '../sync/preview';
import { APP_SCHEMA_VERSION, connectToServer, disconnectFromServer, openAccount, runServerSync, setAutoSync, syncWithProgress } from '../sync/runtime';
import { getSyncStatus } from '../sync/status';
import { SyncError } from '../sync/types';
import { checkServerUrl, isHomeNetworkAddress, LOCAL_NETWORK_HINT, splitInvite, usesPlainHttp } from '../sync/url';
import { useSyncStatus } from '../sync/useSync';
import { FormScroll, KeyboardFrame, useScrollIntoViewOnFocus } from '../ui/Keyboard';
import { isOnboarded } from './save';
import { ServerArt } from './ServerArt';
import { C, CardPhoto, Check, Cta, Foot, Head, Icon, Label, Link, Option, Pair, Round, Sheet, SheetText, Small, SwitchCell, Tap, Title, Tx, useSizes, type IconName } from './ui';

type Stage = 'address' | 'offline' | 'login' | 'join' | 'setup' | 'review' | 'choose' | 'empty' | 'upload' | 'syncing' | 'interrupted' | 'manage';
type SheetName = 'address' | 'password' | 'plain' | 'disconnect';

const PHOTO: Record<Goal, number> = { gain: goalGain, lose: goalLose, maintain: goalMaintain };
const PHASES: { group: Group; name: string; icon: IconName }[] = [
  { group: 'plan', name: 'Training plan', icon: 'calendar' },
  { group: 'logs', name: 'Workouts and meals', icon: 'gym' },
  { group: 'body', name: 'Weight and steps', icon: 'scale' },
];
const NONE: Record<Group, number> = { plan: 0, logs: 0, body: 0 };
const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');
const planLine = (p: NonNullable<Summary['plan']>) => `${p.days} ${p.days === 1 ? 'day' : 'days'} a week${p.minutes ? ` · ${p.minutes} min` : ''}`;

/**
 * Connecting this phone to a server, and looking after that connection. `fresh` is onboarding, where the phone holds
 * nothing yet; otherwise it opens from Settings. Nothing is stored or combined until the button on the last step.
 */
export function ServerFlow({ fresh, onExit, onDone, onBuild }: { fresh?: boolean; onExit: () => void; onDone: () => void | Promise<void>; onBuild?: () => void }) {
  const { app } = useAppState();
  const s = useSizes();
  const insets = useSafeAreaInsets();
  const status = useSyncStatus();
  // Onboarding with an account already on this phone: an earlier restore was cut short, or that account had no plan yet.
  const [resumed] = useState(() => !!fresh && getSyncStatus().state !== 'off');
  const [stage, setStage] = useState<Stage>(() => (getSyncStatus().state === 'off' ? 'address' : fresh ? 'syncing' : 'manage'));
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const [address, setAddress] = useState('');
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [invite, setInvite] = useState('');
  const [conn, setConn] = useState<Connection | null>(null);
  const [there, setThere] = useState<Found | null>(null);
  const [here, setHere] = useState<Summary | null>(null);
  const [pick, setPick] = useState<'server' | 'phone'>('server');
  const [moved, setMoved] = useState(NONE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(0);

  const go = (to: Stage) => {
    setError(null);
    setSheet(null);
    setStage(to);
  };
  const run = async (job: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await job();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  const probe = (to: string, code = invite) =>
    run(async () => {
      setSheet(null);
      setUrl(to);
      try {
        const info = await probeServer(to);
        setStage(info.needsSetup ? 'setup' : code ? 'join' : 'login');
      } catch (e) {
        if (!(e instanceof SyncError) || !['offline', 'server_error'].includes(e.code)) {
          setStage('address');
          throw e;
        }
        setStage('offline');
        if (e.code === 'server_error') throw e; // it answered: say what it said
      }
    });
  const paste = async () => {
    // Loaded here, so a development build made before this was added still opens.
    const text = await import('expo-clipboard').then((c) => c.getStringAsync()).catch(() => '');
    if (!splitInvite(text)) return setError('There is no invite link to paste. Copy the link you were sent, then try again.');
    check(text);
  };
  const check = (from = address) => {
    const link = splitInvite(from);
    const r = checkServerUrl(link?.address ?? from);
    if (!r.ok) return setError(r.reason);
    setAddress(r.url);
    setUrl(r.url);
    if (link) setInvite(link.invite);
    if (usesPlainHttp(r.url)) return setSheet('plain');
    void probe(r.url, link?.invite);
  };

  const enter = (mode: 'login' | 'invite' | 'setup') =>
    run(async () => {
      const who = { name, password, deviceName: Constants.deviceName ?? (Platform.OS === 'ios' ? 'iPhone' : 'Android phone') };
      // Signed in, but reading the account failed: only that is tried again. An invite works once.
      const c = conn ?? (await signIn(url, mode === 'invite' ? { ...who, mode, invite } : { ...who, mode }));
      setConn(c);
      const [server, phone] = [await previewServer(httpTransport(c, APP_SCHEMA_VERSION)), await localSummary(app.db)];
      setThere(server);
      setHere(phone);
      setPick('server');
      setStage(server.plan ? 'review' : phone.plan ? 'upload' : 'empty');
    });
  /** Back to signing in: this phone lets go of the account it just opened. */
  const leave = () => {
    if (conn) void signOutRemote(conn);
    setConn(null);
    setPassword('');
    go('login');
  };
  const typed = (set: (v: string) => void) => (v: string) => {
    if (conn) {
      void signOutRemote(conn);
      setConn(null);
    }
    set(v);
  };

  // A different plan on each side. Signing in again to your own account is not that: the server already has this plan.
  const two = !!there?.plan && !!here?.plan && !there.programIds.includes(here.plan.id);

  const finish = async () => {
    if (two) await keepPlan(app.db, app.store, pick === 'server' ? there! : here!, localDate(new Date()));
    await new Promise((r) => setTimeout(r, 500)); // long enough to see it is complete
    if (!(await isOnboarded(app.db))) {
      if (!conn) return go('empty');
      return onBuild?.();
    }
    await onDone();
    if (!fresh) go('manage');
  };
  const running = useRef(false);
  const stoppedAt = useRef<number | null>(null);
  const sync = async () => {
    if (running.current) return;
    running.current = true;
    go('syncing');
    const hear = (tables: string[]) =>
      setMoved((m) => {
        const next = { ...m };
        for (const t of tables) next[groupOf(t)] += 1;
        return next;
      });
    try {
      if (conn && getSyncStatus().state === 'off') await connectToServer(app, conn, there!, hear);
      else await syncWithProgress(app, hear);
      setMoved({ plan: Infinity, logs: Infinity, body: Infinity });
      await finish();
    } catch (e) {
      stoppedAt.current = getSyncStatus().lastAt;
      setStage('interrupted');
      setError(messageOf(e));
    } finally {
      running.current = false;
    }
  };
  useEffect(() => {
    if (resumed) void sync();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once
  // The app also tries again by itself after a minute: if that worked, carry on.
  useEffect(() => {
    if (stage === 'interrupted' && status.state === 'idle' && status.lastAt !== stoppedAt.current) void sync();
  }, [stage, status.state, status.lastAt]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (stage === 'manage') void app.db.all<{ n: number }>('SELECT COUNT(*) AS n FROM outbox').then((r) => setWaiting(r[0]?.n ?? 0));
  }, [app, stage, status]);

  /** A new phone does not wait: the plan is already here from the review, and the history follows behind the app. */
  const open = () =>
    run(async () => {
      await openAccount(app, conn!, there!);
      await onDone();
    });

  const cancel = () =>
    run(async () => {
      await disconnectFromServer(app);
      if (fresh && !resumed) await eraseAllData(app.db); // half an account is worse than none, and nothing here was the phone's own
      setConn(null);
      setMoved(NONE);
      onExit();
    });
  const signInAgain = () =>
    run(async () => {
      const at = status.server ?? '';
      setName(status.userName ?? '');
      setPassword('');
      setInvite('');
      setMoved(NONE);
      setAddress(at);
      setUrl(at);
      await disconnectFromServer(app);
      setConn(null);
      setStage('login');
    });

  const back: (() => void) | null =
    stage === 'syncing' ? null // it ends by itself, one way or the other
    : stage === 'address' || stage === 'manage' ? onExit
    : stage === 'offline' || stage === 'login' || stage === 'setup' ? () => go('address')
    : stage === 'join' ? () => go('login')
    : stage === 'choose' ? () => go('review')
    : stage === 'interrupted' ? () => void cancel()
    : conn ? leave : onExit;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (sheet) setSheet(null);
      else if (!busy) back?.();
      return true;
    });
    return () => sub.remove();
  });

  const who = { name: conn?.userName ?? status.userName ?? '', url: conn?.url ?? status.server ?? url };
  const newAccount = stage === 'join' || stage === 'setup';
  const signedOut = status.error?.code === 'unauthorized';
  const art = Math.min(222, Math.max(120, (s.short ? 19 : 24) * s.vh));

  let body: ReactNode = null;
  let main: { label: string; press: () => void; off?: boolean } | null = null;
  let other: { label: string; press: () => void } | null = null;

  if (stage === 'address') {
    body = (
      <>
        <ServerArt height={art} />
        <Head title="Connect your server" sub="Enter the address of your self-hosted Kaizen server to find your account." />
        <Field label="Server address" icon="link" value={address} onChangeText={(t) => { setAddress(t); setInvite(''); setError(null); }} placeholder="https://fit.example.com" keyboardType="url" returnKeyType="go" onSubmitEditing={() => check()} />
        {error ? <Tx accessibilityLiveRegion="polite" size={14} color="#FFB297" style={{ marginTop: 10 }}>{error}</Tx> : null}
        <Tx size={14} lh={1.5} color={C.grey} style={{ marginTop: 12 }}>Include the port or path, if there is one.</Tx>
        <Tap onPress={() => void paste()} style={{ marginTop: 16, minHeight: 66, borderRadius: 19, backgroundColor: C.card, paddingHorizontal: s.cellH, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <Icon name="paste" size={22} color={C.green} />
          <View style={{ flex: 1 }}>
            <Tx bold size={16}>Paste invite</Tx>
            <Small>Copied a link from a friend? Join in one tap</Small>
          </View>
          <Icon name="next" size={18} color={C.grey} />
        </Tap>
        <View style={{ alignItems: 'flex-start', marginTop: 4 }}><Link label="Where do I find this?" onPress={() => setSheet('address')} /></View>
      </>
    );
    main = { label: busy ? 'Checking…' : 'Check server', press: () => check(), off: address.trim() === '' };
    other = { label: 'Continue on this device', press: fresh && onBuild ? onBuild : onExit };
  } else if (stage === 'offline') {
    body = (
      <>
        <ServerArt bad height={art} />
        <Head title="Server unavailable" sub={error ?? 'Kaizen couldn’t reach this address.'} />
        <Panel><Tx size={14}>{url}</Tx></Panel>
        <Label title="Things to check" />
        <Tx lh={1.46} color={C.grey}>Check the address and port, and that the server is running. If it is private, join your home network or connect to your VPN.{isHomeNetworkAddress(url) ? LOCAL_NETWORK_HINT : ''}</Tx>
        <Note>Your data on this device is unchanged.</Note>
      </>
    );
    main = { label: busy ? 'Checking…' : 'Try again', press: () => void probe(url) };
    other = { label: 'Edit server address', press: () => go('address') };
  } else if (stage === 'login' || newAccount) {
    const mode = stage === 'login' ? 'login' : stage === 'join' ? 'invite' : 'setup';
    const ready = name.trim() !== '' && password.length >= 8 && (stage !== 'join' || invite.trim() !== '');
    const submit = () => void (ready && enter(mode));
    body = (
      <>
        <Head
          title={stage === 'login' ? 'Welcome back' : stage === 'join' ? 'Create an account' : 'Set up your server'}
          sub={stage === 'login' ? 'Sign in with your account on this server.' : stage === 'join' ? 'Join this server using an invitation from its admin.' : 'This server is new. Your account will be its admin, and you can invite others later.'}
        />
        <Panel style={{ flexDirection: 'row', alignItems: 'center', gap: 13 }}>
          <View style={{ width: 44, height: 44, borderRadius: 13, backgroundColor: '#27282A', alignItems: 'center', justifyContent: 'center' }}><Icon name="server" size={24} color={C.green} width={1.6} /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: C.green }} />
              <Tx bold size={13} color={C.green}>Server found</Tx>
            </View>
            <Tx size={14}>{url}</Tx>
          </View>
          <Link label="Edit" onPress={() => go('address')} />
        </Panel>
        {stage === 'join' ? <Field label="Invitation link or code" icon="link" value={invite} onChangeText={typed(setInvite)} /> : null}
        <Field label={newAccount ? 'Pick a name' : 'Name'} icon="user" value={name} onChangeText={typed(setName)} textContentType="username" autoComplete="username" />
        <Field
          label={newAccount ? 'New password' : 'Password'} icon="lock" secret value={password} onChangeText={typed(setPassword)} placeholder={newAccount ? 'At least 8 characters' : undefined}
          textContentType={newAccount ? 'newPassword' : 'password'} autoComplete={newAccount ? 'new-password' : 'current-password'} returnKeyType="go" onSubmitEditing={submit}
        />
        {stage === 'login' ? <View style={{ alignItems: 'flex-start', marginTop: 4 }}><Link label="Forgot password?" onPress={() => setSheet('password')} /></View> : null}
        {error ? <Note bad>{error}</Note> : null}
      </>
    );
    main = { label: busy ? (conn ? 'Reading your account…' : 'Signing in…') : newAccount ? 'Create account' : error ? 'Try sign-in again' : 'Sign in', press: submit, off: !ready };
    other = stage === 'login' ? { label: 'Have an invitation? Create account', press: () => go('join') } : stage === 'join' ? { label: 'Already a member? Sign in', press: () => go('login') } : null;
  } else if (stage === 'review' && there?.plan) {
    body = (
      <>
        <Head title="We found your plan" sub="Review the account and history before syncing." gap={8} />
        <Persona {...who} />
        <PlanCard tag="Saved routine" plan={there.plan} />
        <Label title="On your server"><Small style={{ marginTop: 0 }}>Updated {agoText(there.changedAt, Date.now())}</Small></Label>
        <Counts of={there} />
        <Note>{two ? 'This phone already has a plan. Choose which one to use on the next screen.' : fresh ? 'Your plan opens right away, and your history keeps syncing while you look around.' : 'Your plan and logs will sync with this phone.'}</Note>
      </>
    );
    main = two ? { label: 'Choose a plan', press: () => go('choose') } : { label: 'Sync to this phone', press: () => void (fresh ? open() : sync()) };
    other = { label: 'Back to sign in', press: leave };
  } else if (stage === 'choose' && there?.plan && here?.plan) {
    body = (
      <>
        <Head title="Two plans found" sub="Choose which one to train on. You can switch later in Programs." />
        <View accessibilityRole="radiogroup" style={{ gap: 12 }}>
          <Option title="Use the server plan" sub={`${there.plan.name} · ${planLine(there.plan)}`} on={pick === 'server'} onPress={() => setPick('server')} />
          <Option title="Use this phone’s plan" sub={`${here.plan.name} · ${planLine(here.plan)}`} on={pick === 'phone'} onPress={() => setPick('phone')} />
        </View>
        <Label title="What happens to my data?" />
        <Panel rows>
          <Fact first icon="target" name="Goal and targets" value={pick === 'server' ? 'From the server' : 'From this phone'} />
          <Fact icon="gym" name="Workouts, meals, weight" value="Both kept" />
          <Fact icon="calendar" name="The other plan" value="In Programs" />
        </Panel>
        <Note>The history on this phone and on the server is combined into {who.name}’s account. This cannot be undone.</Note>
      </>
    );
    main = { label: pick === 'server' ? 'Sync server plan' : 'Sync this phone’s plan', press: () => void sync() };
    other = { label: 'Cancel', press: onExitClean };
  } else if (stage === 'upload' && here?.plan) {
    body = (
      <>
        <Head title="Confirm upload" sub="This account has no plan yet. Review what will be copied to your server." gap={8} />
        <Persona {...who} />
        <PlanCard tag="On this phone" plan={here.plan} />
        <Label title="Included in sync" />
        <Counts of={here} />
        <Note>Your copy stays on this device. Progress photos are never uploaded.</Note>
      </>
    );
    main = { label: 'Upload and sync', press: () => void sync() };
    other = { label: 'Stay on this device', press: onExitClean };
  } else if (stage === 'empty') {
    body = (
      <>
        <Head title="No plan here yet" sub="You’re signed in. Build a plan and it is saved to this account too." gap={8} />
        <Persona {...who} />
        {there ? <Counts of={there} /> : null}
        <Note>Expected to see a plan? Double-check the account and server address before starting fresh.</Note>
      </>
    );
    main = { label: 'Build my plan', press: () => (conn ? void sync() : onBuild?.()) };
    other = conn ? { label: 'Back to sign in', press: leave } : { label: 'Use another account', press: () => void signInAgain() };
  } else if (stage === 'syncing' || stage === 'interrupted') {
    const bad = stage === 'interrupted';
    // Rows from this phone go up and come back once; the server's come down.
    const total = (g: Group) => (there?.rows[g] ?? 0) + 2 * (here?.rows[g] ?? 0);
    const all = PHASES.reduce((n, p) => n + total(p.group), 0);
    const part = PHASES.reduce((n, p) => n + Math.min(moved[p.group], total(p.group)), 0);
    const complete = moved.plan === Infinity;
    const percent = complete ? 100 : all === 0 ? 0 : Math.min(99, Math.floor((part / all) * 100));
    body = (
      <>
        <ServerArt bad={bad} height={art} />
        <Head title={bad ? 'Sync interrupted' : stage === 'syncing' && there?.plan ? (two ? 'Combining your data' : 'Restoring your plan') : here?.plan ? 'Uploading your plan' : 'Connecting'} sub={bad ? `${error ?? 'The connection dropped.'} Resume to carry on from where it stopped.` : hostOf(who.url)} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Tx bold size={15} style={{ fontVariant: ['tabular-nums'] }}>{percent}%</Tx>
          <Small style={{ marginTop: 0 }}>{bad ? 'Paused' : complete ? 'Done' : 'Syncing'}</Small>
        </View>
        <View accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }} style={{ marginTop: 10, marginBottom: 20, height: 6, borderRadius: 9, backgroundColor: '#303032', overflow: 'hidden' }}>
          <View style={{ width: `${percent}%`, height: '100%', borderRadius: 9, backgroundColor: C.green }} />
        </View>
        {PHASES.map((p, i) => {
          const done = complete || (total(p.group) > 0 && moved[p.group] >= total(p.group));
          return (
            <View key={p.group} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 15, borderTopWidth: i ? 1 : 0, borderColor: C.edge }}>
              <Icon name={p.icon} color="#B9BAC0" />
              <Tx size={16} style={{ flex: 1 }}>{p.name}</Tx>
              {done ? <Check on /> : moved[p.group] > 0 && !bad ? <ActivityIndicator size="small" color={C.green} /> : <Small style={{ marginTop: 0 }}>{bad && moved[p.group] > 0 ? 'Partly' : 'Waiting'}</Small>}
            </View>
          );
        })}
      </>
    );
    if (bad) {
      main = { label: 'Resume sync', press: () => void sync() };
      other = { label: 'Cancel sync', press: () => void cancel() };
    } else if (!fresh && !two) {
      other = { label: 'Continue in background', press: onExit }; // with two plans the choice is made at the end, so that one waits
    }
  } else if (stage === 'manage') {
    const state = signedOut ? 'Signed out' : status.state === 'syncing' ? 'Syncing…' : status.error ? 'Not reached' : status.paused ? 'Paused' : 'Connected';
    body = (
      <>
        <Head title="Your server" sub={status.paused ? 'Changes stay on this device until you sync.' : 'Your plan and logs sync with your self-hosted server.'} gap={8} />
        <Persona {...who} />
        <Panel rows>
          <Fact first icon="server" name="Status" value={state} />
          <Fact icon="sync" name="Last sync" value={agoText(status.lastAt, Date.now()).replace(/^[a-z]/, (c) => c.toUpperCase())} />
          <Fact icon="up" name="Waiting to upload" value={waiting === 0 ? 'Nothing' : `${waiting} ${waiting === 1 ? 'change' : 'changes'}`} />
        </Panel>
        {signedOut ? <Note bad>The server signed this phone out. Sign in again; nothing on the phone is lost.</Note> : status.error ? <Note bad>{status.error.message}</Note> : null}
        <SwitchCell icon="sync" title="Automatic sync" sub="Plan, meals and activity" on={!status.paused} onPress={() => void setAutoSync(app, status.paused)} style={{ marginTop: 15 }} />
        <Tap accessibilityRole="link" onPress={() => void Linking.openURL(who.url)} style={{ marginTop: 12, minHeight: 60, borderRadius: 19, backgroundColor: C.card, paddingHorizontal: s.cellH, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <Icon name="link" size={22} />
          <Tx bold size={16} style={{ flex: 1 }}>Open the web dashboard</Tx>
          <Icon name="next" size={18} color={C.grey} />
        </Tap>
      </>
    );
    main = signedOut ? { label: 'Sign in again', press: () => void signInAgain() } : { label: status.state === 'syncing' ? 'Syncing…' : 'Sync now', press: () => void runServerSync(app), off: status.state === 'syncing' };
    other = { label: 'Disconnect server', press: () => setSheet('disconnect') };
  }

  /** Leaves without connecting: the account opened for the preview is let go. */
  function onExitClean() {
    if (conn) void signOutRemote(conn);
    onExit();
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <KeyboardFrame transparent>
        <View style={{ marginTop: insets.top, height: s.nav, paddingHorizontal: s.pad, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {back ? <Round icon="back" label="Back" onPress={() => { if (!busy) back(); }} style={{ marginLeft: -3 }} /> : null}
          <Tx bold size={11} ls={1.45} color="#C3C3C8">{stage === 'manage' ? 'SERVER SETTINGS' : 'SELF-HOSTED'}</Tx>
        </View>
        <FormScroll key={stage} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: s.pad, paddingBottom: 14 }} showsVerticalScrollIndicator={false}>
          <Animated.View entering={FadeIn.duration(220)}>{body}</Animated.View>
        </FormScroll>
        <Foot>
          {main ? <Cta label={main.label} icon="arrow" onPress={main.press} disabled={busy || main.off} /> : null}
          {other ? <Tap onPress={other.press} disabled={busy} style={{ minHeight: 42, alignItems: 'center', justifyContent: 'center' }}><Tx bold size={14} color="#D5D5D7">{other.label}</Tx></Tap> : null}
        </Foot>
      </KeyboardFrame>

      {sheet === 'address' ? (
        <Sheet title="Find your address" onClose={() => setSheet(null)}>
          <SheetText>It is the address you open in a browser to see your Kaizen dashboard, such as https://fit.example.com. Include the port if it has one, such as 192.168.1.20:8420.</SheetText>
          <SheetText>If someone else runs the server, ask them for an invite link and paste it here. A private server may need you to be on its network.</SheetText>
          <Cta label="Got it" onPress={() => setSheet(null)} />
        </Sheet>
      ) : null}
      {sheet === 'password' ? (
        <Sheet title="Recover access" onClose={() => setSheet(null)}>
          <SheetText>Your own server keeps your account, so Kaizen cannot send a reset email. If another phone or browser is still signed in, your data is safe there. Otherwise ask the person who runs the server for a new invitation.</SheetText>
          <Cta label="Back to sign in" onPress={() => setSheet(null)} />
        </Sheet>
      ) : null}
      {sheet === 'plain' ? (
        <Sheet title="Not encrypted" onClose={() => setSheet(null)}>
          <SheetText>This address starts with http, so your password and data cross the network as plain text. That is fine on your own home network or on Tailscale. Only continue if that is where this server is.</SheetText>
          <Cta label="Continue" onPress={() => void probe(url)} />
        </Sheet>
      ) : null}
      {sheet === 'disconnect' ? (
        <Sheet title="Disconnect server?" onClose={() => setSheet(null)}>
          <SheetText>Your plan and logs stay on this phone, and your account stays on the server. They stop syncing until you connect again.</SheetText>
          {waiting > 0 ? <SheetText>{waiting === 1 ? '1 change has' : `${waiting} changes have`} not reached the server yet.</SheetText> : null}
          <Cta label={busy ? 'Disconnecting…' : 'Disconnect'} disabled={busy} onPress={() => void run(async () => { await disconnectFromServer(app); onExit(); })} />
        </Sheet>
      ) : null}
    </View>
  );
}

const Panel = ({ rows, style, children }: { rows?: boolean; style?: object; children: ReactNode }) => (
  <View style={[{ backgroundColor: '#1A1A1C', borderRadius: 18, paddingHorizontal: 17, paddingVertical: rows ? 6 : 15 }, style]}>{children}</View>
);

const Fact = ({ first, icon, name, value }: { first?: boolean; icon: IconName; name: string; value: string }) => (
  <Pair first={first} height={49}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 }}>
      <Icon name={icon} size={18} color={C.grey} />
      <Tx color={C.grey} style={{ flexShrink: 1 }}>{name}</Tx>
    </View>
    <Tx bold>{value}</Tx>
  </Pair>
);

const Counts = ({ of }: { of: Summary }) => (
  <Panel rows>
    <Fact first icon="gym" name="Workouts" value={of.workouts.toLocaleString('en-US')} />
    <Fact icon="food" name="Meals" value={of.meals.toLocaleString('en-US')} />
    <Fact icon="scale" name="Weigh-ins" value={of.weighIns.toLocaleString('en-US')} />
  </Panel>
);

const Note = ({ bad, children }: { bad?: boolean; children: ReactNode }) => (
  <View accessibilityLiveRegion={bad ? 'polite' : 'none'} style={{ flexDirection: 'row', gap: 10, padding: 14, marginTop: 18, borderWidth: 1, borderRadius: 15, borderColor: bad ? '#513529' : '#343538', backgroundColor: bad ? '#2E201D' : 'transparent' }}>
    <View style={{ marginTop: 1 }}><Icon name={bad ? 'alert' : 'info'} size={18} color={bad ? '#FFB08B' : C.green} /></View>
    <Tx size={13.5} lh={1.48} color={bad ? '#FFC2A4' : '#C3C4C8'} style={{ flex: 1 }}>{children}</Tx>
  </View>
);

const Persona = ({ name, url }: { name: string; url: string }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13 }}>
    <View style={{ width: 45, height: 45, borderRadius: 23, backgroundColor: '#343531', alignItems: 'center', justifyContent: 'center' }}>
      <Tx size={16} color="#E0FCA1">{name.trim().split(/\s+/).map((w) => [...w][0] ?? '').slice(0, 2).join('').toUpperCase()}</Tx>
    </View>
    <View style={{ flex: 1, minWidth: 0 }}>
      <Tx bold size={18} ls={-0.45} numberOfLines={1}>{name}</Tx>
      <Tx size={14}>{url}</Tx>
    </View>
  </View>
);

const PlanCard = ({ tag, plan }: { tag: string; plan: NonNullable<Summary['plan']> }) => {
  const s = useSizes();
  return (
    <View style={{ minHeight: s.short ? 110 : 128, borderRadius: 18, overflow: 'hidden', backgroundColor: '#151515', padding: 19, gap: 7, justifyContent: 'center', alignItems: 'flex-start' }}>
      <CardPhoto image={PHOTO[plan.goal]} fade="linear-gradient(90deg, rgb(21,21,21) 30%, rgba(21,21,21,0) 84%)" />
      <Tx bold size={11} ls={1.55} color={C.green}>{tag.toUpperCase()}</Tx>
      <Title size={24}>{plan.name}</Title>
      <Small color="#D1D1D1" style={{ marginTop: 0 }}>{planLine(plan)}</Small>
    </View>
  );
};

function Field({ label, icon, secret, ...rest }: TextInputProps & { label: string; icon: IconName; secret?: boolean }) {
  const s = useSizes();
  const focus = useScrollIntoViewOnFocus();
  const [on, setOn] = useState(false);
  const [shown, setShown] = useState(false);
  return (
    <View style={{ marginTop: s.short ? 9 : 14 }}>
      <Tx bold size={14} style={{ marginTop: 8, marginBottom: 12 }}>{label}</Tx>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: s.short ? 53 : 59, paddingLeft: 15, paddingRight: secret ? 6 : 15, backgroundColor: '#1C1C1F', borderWidth: 1, borderColor: on ? C.green : '#363638', borderRadius: 15 }}>
        <Icon name={icon} size={20} color="#A8A9AB" />
        <TextInput
          ref={focus.ref}
          onFocus={() => { setOn(true); focus.onFocus(); }}
          onBlur={() => setOn(false)}
          accessibilityLabel={label}
          placeholderTextColor="#77777C"
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry={secret && !shown}
          style={{ flex: 1, alignSelf: 'stretch', paddingVertical: 0, color: C.text, fontFamily: 'DMSans_400Regular', fontSize: 16 }}
          {...rest}
        />
        {secret ? <Tap accessibilityLabel={shown ? 'Hide password' : 'Show password'} onPress={() => setShown(!shown)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name={shown ? 'eyeOff' : 'eye'} size={20} color="#C3C3C7" /></Tap> : null}
      </View>
    </View>
  );
}
