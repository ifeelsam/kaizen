import { localDate, paceOptions } from '@fitness/stats';
import Constants from 'expo-constants';
import { File, Paths } from 'expo-file-system';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, Switch, View } from 'react-native';
import { FormScroll, KeyboardFrame } from '../ui/Keyboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HEALTH_OPTIONS } from '../health/options';
import { appReturns } from '../health/appReturns';
import { askPermissions } from '../health/permissions';
import { getHealthBridge, lastHealthSyncReport, runHealthSync } from '../health/runtime';
import type { Permission } from '../health/types';
import { agoText, hostOf } from '../sync/format';
import { disconnectFromServer, runServerSync } from '../sync/runtime';
import { ServerForm } from '../sync/ServerForm';
import { useSyncStatus } from '../sync/useSync';
import { loadSettings, saveSettings, type Settings, type SettingsPatch } from '../settings/db';
import { exportAll } from '../settings/export';
import { suggestTargets } from '../settings/suggest';
import { useAppState } from '../state';
import { color, font } from '../theme';
import { fmtWeight, toKg, weightLabel, type Units } from '../units/convert';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { notificationsAllowed, syncWorkoutReminders } from '../notifications/schedule';
import { NumberField } from '../ui/NumberField';
import { Rise } from '../ui/Rise';
import { Segmented } from '../ui/Segmented';
import { T } from '../ui/Text';
import { StatusBarShield } from '../ui/StatusBarShield';
import { clock } from '../workout/cursor';
import { Glyph } from '../ui/Glyphs';

const REMINDER_TIMES = ['06:30', '07:30', '12:30', '17:30', '18:30', '19:30'];

export default function SettingsScreen() {
  const { app, units, setUnits } = useAppState();
  const insets = useSafeAreaInsets();
  const [s, setS] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [latestKg, setLatestKg] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const reload = useCallback(async () => setS(await loadSettings(app.db)), [app]);
  useEffect(() => {
    void reload();
    void app.db.all<{ weight_kg: number }>('SELECT weight_kg FROM weigh_ins WHERE deleted = 0 ORDER BY measured_at DESC LIMIT 1').then((r) => setLatestKg(r[0]?.weight_kg ?? null));
  }, [app, reload]);

  /** Saves a change and shows the saved state; a rejected value shows its reason and nothing changes. */
  const setReminder = async (time: string | null) => {
    if (time !== null && !(await notificationsAllowed(true))) {
      setError('Notifications are off for Kaizen. Allow them in your phone settings to get reminders.');
      return;
    }
    await save({ reminderTime: time });
    void syncWorkoutReminders(app.db).catch(() => undefined);
  };
  const save = async (patch: SettingsPatch) => {
    if (!s) return;
    setError(null);
    setNote(null);
    try {
      await saveSettings(app.store, s.id, patch);
      if (patch.units) setUnits(patch.units);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
    }
    await reload();
  };

  if (!s) return <View style={{ flex: 1, backgroundColor: color.bg }} />;
  const suggestion = suggestTargets({ sex: s.sex, birthDate: s.birthDate, heightCm: s.heightCm, activity: s.activity, goal: s.goal, paceKgPerWeek: s.paceKgPerWeek, weightKg: latestKg, today: localDate(new Date()) });
  const differs = suggestion && (suggestion.kcal !== s.kcal || suggestion.protein !== s.protein);
  const paces = paceOptions(s.goal, latestKg ?? 70);
  const inUnit = (kg: number) => Number(fmtWeight(kg, units));

  return (
    <KeyboardFrame>
      <StatusBarShield />
      <FormScroll contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: insets.bottom + 32, gap: 22 }}>
        <Rise style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: color.surface1, alignItems: 'center', justifyContent: 'center' }}>
            <Glyph name="back" size={22} />
          </Pressable>
          <T v="title">Settings</T>
        </Rise>

        <Rise delay={50}>
          <ServerSection />
          {error ? <T v="muted" style={{ color: color.danger, marginTop: 10 }}>{error}</T> : null}
        </Rise>

        <Section title="Goal and targets" delay={100}>
          <View style={{ gap: 14 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {([['lose', 'Lose fat'], ['maintain', 'Maintain'], ['gain', 'Build muscle']] as const).map(([g, label]) => (
                <Chip key={g} label={label} selected={s.goal === g} onPress={() => void save(g === 'maintain' ? { goal: g } : { goal: g, paceKgPerWeek: g === 'gain' ? 0.25 : 0.5, goalKg: s.goalKg ?? (latestKg ? latestKg + (g === 'gain' ? 3 : -5) : null) })} />
              ))}
            </View>
            {s.goal !== 'maintain' ? (
              <>
                <NumberField label="Goal weight" value={inUnit(s.goalKg ?? latestKg ?? 70)} onChange={(v) => void save({ goalKg: toKg(v, units) })} min={units === 'imperial' ? 66 : 30} max={units === 'imperial' ? 660 : 300} step={0.5} decimals={1} unit={weightLabel(units)} />
                <View style={{ gap: 8 }}>
                  <T v="label">Pace, kg per week</T>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {paces.map((p) => <Chip key={p} label={`${p}`} selected={s.paceKgPerWeek === p} onPress={() => void save({ paceKgPerWeek: p })} />)}
                  </View>
                </View>
              </>
            ) : null}
            <NumberField label="Calories a day" value={s.kcal ?? 2000} onChange={(v) => void save({ kcal: v })} min={800} max={6000} step={50} unit="kcal" />
            <NumberField label="Protein a day" value={s.protein ?? 100} onChange={(v) => void save({ protein: v })} min={0} max={500} step={5} unit="g" />
            <NumberField label="Steps a day" value={s.stepsTarget} onChange={(v) => void save({ stepsTarget: v })} min={1000} max={50000} step={500} />
            {differs ? (
              <View style={{ gap: 8 }}>
                <T v="muted">For this goal and your latest weight, the formula suggests {suggestion.kcal.toLocaleString('en-US')} kcal and {suggestion.protein} g protein{suggestion.clamped ? ' (held at a safe floor, so slower than the pace)' : ''}.</T>
                <Button kind="secondary" label="Use the suggestion" onPress={() => void save({ kcal: suggestion.kcal, protein: suggestion.protein })} />
              </View>
            ) : null}
          </View>
        </Section>

        <Section title="Training" delay={150}>
          <View style={{ gap: 14 }}>
            <View style={{ gap: 8 }}>
              <T v="strong" style={{ fontSize: 15 }}>Workout reminder</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Chip label="Off" selected={s.reminderTime === null} onPress={() => void setReminder(null)} />
                {REMINDER_TIMES.map((t) => <Chip key={t} label={t} selected={s.reminderTime === t} onPress={() => void setReminder(t)} />)}
              </View>
              <T v="muted">One nudge on training days, at this time, following your plan and any swapped days.</T>
            </View>
            <View>
              <T v="strong" style={{ fontSize: 15 }}>Program</T>
              <T v="muted">{s.programName ?? 'None'}</T>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <T v="strong" style={{ fontSize: 15 }}>Default rest</T>
                <T v="muted">Change any rest by 15 s mid-workout</T>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: 22, backgroundColor: color.surface2 }}>
                <Stepper label="15 seconds less" sign="−" onPress={() => void save({ defaultRestS: Math.max(15, s.defaultRestS - 15) })} />
                <T v="strong" style={{ minWidth: 48, textAlign: 'center', fontFamily: font.extrabold, fontVariant: ['tabular-nums'] }}>{clock(s.defaultRestS * 1000)}</T>
                <Stepper label="15 seconds more" sign="+" onPress={() => void save({ defaultRestS: Math.min(600, s.defaultRestS + 15) })} />
              </View>
            </View>
          </View>
        </Section>

        <HealthSection delay={200} />

        <Section title="Units" delay={250}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <T v="strong" style={{ fontSize: 15 }}>Weight</T>
              <T v="muted">Stored in kg either way</T>
            </View>
            <Segmented<Units> label="Weight unit" value={units} onChange={(u) => void save({ units: u })} options={[{ value: 'metric', label: 'kg' }, { value: 'imperial', label: 'lb' }]} />
          </View>
        </Section>

        <Section title="Your data" delay={300}>
          <ExportRow note={note} setNote={setNote} />
        </Section>

        <T v="muted" style={{ textAlign: 'center' }}>Version {Constants.expoConfig?.version ?? '0.1.0'}</T>
      </FormScroll>
    </KeyboardFrame>
  );
}

const Section = ({ title, delay, children }: { title: string; delay: number; children: React.ReactNode }) => (
  <Rise delay={delay}>
    <T v="strong" style={{ fontSize: 13, color: color.muted, marginLeft: 6, marginBottom: 8 }}>{title}</T>
    <View style={{ borderRadius: 22, backgroundColor: color.surface1, padding: 16 }}>{children}</View>
  </Rise>
);

function ServerSection() {
  const { app } = useAppState();
  const sync = useSyncStatus();
  const [form, setForm] = useState<{ url: string } | null>(null);
  const card = { borderRadius: 24, backgroundColor: color.surface1, paddingVertical: 14, paddingHorizontal: 16, gap: 10 } as const;

  if (sync.state === 'off' || form) {
    return (
      <View style={card}>
        <View>
          <T v="strong" style={{ fontSize: 17, fontFamily: font.extrabold }}>This phone</T>
          <T v="muted">Your data is stored on this device. Connect a server to sync across phones and keep a backup.</T>
        </View>
        {form ? <ServerForm initialUrl={form.url} onConnected={() => setForm(null)} /> : <Button label="Connect a server" kind="secondary" onPress={() => setForm({ url: '' })} />}
      </View>
    );
  }

  const signedOut = sync.error?.code === 'unauthorized';
  const signOut = () =>
    Alert.alert('Sign out of this server?', 'Everything stays on this phone. It just stops syncing until you connect again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => void disconnectFromServer(app) },
    ]);
  const signInAgain = async () => {
    const url = sync.server ?? '';
    await disconnectFromServer(app);
    setForm({ url });
  };

  return (
    <View style={card}>
      <View>
        <T v="strong" style={{ fontSize: 17, fontFamily: font.extrabold }}>{hostOf(sync.server ?? '')}</T>
        <T v="muted">Signed in as {sync.userName}</T>
        <T v="muted">{sync.state === 'syncing' ? 'Syncing…' : `Last synced ${agoText(sync.lastAt, Date.now())}`}</T>
      </View>
      {sync.error ? (
        <T v="muted" style={{ color: color.danger }}>
          {signedOut ? 'The server signed this phone out. Sign in again; nothing on the phone is lost.' : sync.error.message}
        </T>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {signedOut ? (
          <Button label="Sign in again" onPress={() => void signInAgain()} style={{ flex: 1 }} />
        ) : (
          <Button label="Sync now" kind="secondary" disabled={sync.state === 'syncing'} onPress={() => void runServerSync(app)} style={{ flex: 1 }} />
        )}
        <Button label="Sign out" kind="secondary" onPress={signOut} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

const Stepper = ({ label, sign, onPress }: { label: string; sign: string; onPress: () => void }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
    <T v="strong" style={{ fontSize: 20 }}>{sign}</T>
  </Pressable>
);

function HealthSection({ delay }: { delay: number }) {
  const bridge = getHealthBridge();
  const { app } = useAppState();
  const [status, setStatus] = useState<'available' | 'update-required' | 'unavailable' | null>(null);
  const [granted, setGranted] = useState<Permission[]>([]);
  const [wanted, setWanted] = useState<Set<Permission>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!bridge) return;
    void bridge.status().then(async (st) => {
      setStatus(st);
      if (st === 'available') setGranted(await bridge.granted());
    });
  }, [bridge]);

  if (!bridge) return null; // iPhone: Apple Health comes in phase 4

  const ask = async () => {
    setBusy(true);
    try {
      setGranted(await askPermissions(bridge, [...wanted], { onReturn: appReturns }));
      setWanted(new Set());
      await runHealthSync(app);
      setMsg(null);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Could not ask for permission.');
    } finally {
      setBusy(false);
    }
  };
  const syncNow = async () => {
    setBusy(true);
    await runHealthSync(app);
    const r = lastHealthSyncReport();
    setMsg(r ? (r.errors.length ? `Some things failed: ${r.errors.join('; ')}` : `Synced. ${r.written} written, ${r.removed} removed.`) : 'Nothing to sync.');
    setBusy(false);
  };

  return (
    <Section title="Health Connect" delay={delay}>
      {status === 'unavailable' || status === 'update-required' ? (
        <T v="body">{status === 'update-required' ? 'Health Connect needs an update from Google Play.' : 'Health Connect is not on this phone.'}</T>
      ) : (
        <View style={{ gap: 12 }}>
          {HEALTH_OPTIONS.map((o) => (
            <View key={o.perm} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <T v="strong" style={{ fontSize: 15 }}>{o.label}</T>
                <T v="muted">{o.hint}</T>
              </View>
              {granted.includes(o.perm) ? (
                <T v="label" style={{ color: color.lime, fontFamily: font.bold }}>Allowed</T>
              ) : (
                <Switch accessibilityLabel={o.label} value={wanted.has(o.perm)} onValueChange={(on) => setWanted((w) => { const n = new Set(w); on ? n.add(o.perm) : n.delete(o.perm); return n; })} trackColor={{ true: color.lime, false: color.surface2 }} thumbColor={color.text} />
              )}
            </View>
          ))}
          {wanted.size > 0 ? <Button label="Allow selected" onPress={() => void ask()} disabled={busy} /> : null}
          <Button kind="secondary" label={busy ? 'Working…' : 'Sync now'} onPress={() => void syncNow()} disabled={busy || granted.length === 0} />
          <T v="muted">To take back a permission, use Health Connect's own settings: Android allows revoking only there.</T>
          {msg ? <T v="muted">{msg}</T> : null}
        </View>
      )}
    </Section>
  );
}

function ExportRow({ note, setNote }: { note: string | null; setNote: (n: string | null) => void }) {
  const { app } = useAppState();
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    setNote(null);
    try {
      const data = await exportAll(app.db, Date.now());
      const file = new File(Paths.cache, `kaizen-export-${localDate(new Date())}.json`);
      file.create({ overwrite: true });
      await file.write(JSON.stringify(data, null, 2));
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Export Kaizen data' });
      else setNote(`Saved to ${file.uri}`);
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Could not export.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 10 }}>
      <View>
        <T v="strong" style={{ fontSize: 15 }}>Export everything</T>
        <T v="muted">Workouts, food, weight and settings as one JSON file</T>
      </View>
      <Button kind="secondary" label={busy ? 'Preparing…' : 'Export'} onPress={() => void run()} disabled={busy} />
      {note ? <T v="muted">{note}</T> : null}
    </View>
  );
}
