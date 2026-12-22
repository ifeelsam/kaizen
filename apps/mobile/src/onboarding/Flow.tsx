import { assignWeekdays, firstSessionWeekday, programTypes, templates, type Equipment } from '@fitness/data';
import { addDays, localDate, paceOptions, weekdayOf, type ActivityLevel, type Goal, type Sex } from '@fitness/stats';
import { useEffect, useMemo, useState } from 'react';
import { getHealthBridge, scheduleHealthSync } from '../health/runtime';
import { ServerForm } from '../sync/ServerForm';
import { useSyncStatus } from '../sync/useSync';
import { loadSettings } from '../settings/db';
import { HEALTH_OPTIONS } from '../health/options';
import { appReturns } from '../health/appReturns';
import { askPermissions } from '../health/permissions';
import type { Permission } from '../health/types';
import { Linking, Pressable, Switch, View } from 'react-native';
import { FormScroll, KeyboardFrame } from '../ui/Keyboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Chip } from '../ui/Chip';
import { NumberField } from '../ui/NumberField';
import { Rise } from '../ui/Rise';
import { T } from '../ui/Text';
import { useAppState } from '../state';
import { color, font } from '../theme';
import { derive, type Draft } from './derive';
import { isOnboarded, saveOnboarding, type Answers, type Experience } from './save';
import { notificationsAllowed } from '../notifications/schedule';

// Health Connect comes second, not eighth as in the plan's list: it has to be asked before 'about' for weight to prefill.
// TODO(later): prefill height too (needs a height read permission), and set the activity level from average steps.
// The step is left out on a device with no Health Connect (iPhone: Apple Health arrives in phase 4).
const STEPS = ['where', 'health', 'about', 'goal', 'targets', 'training', 'program', 'reminders'] as const;
type StepId = (typeof STEPS)[number];

interface Full extends Draft {
  experience: Experience;
  daysPerWeek: number;
  minutesPerSession: number;
  equipment: Equipment | null;
  templateId: string | null;
  weekdays: number[] | null;
  startWeekday: number | null;
  reminderTime: string | null;
}

const initial: Full = {
  sex: null, ageYears: 30, heightCm: 170, weightKg: 70,
  goal: null, goalWeightKg: 65, paceKgPerWeek: 0.5, activity: 'light',
  kcalOverride: null, proteinOverride: null,
  experience: 'beginner', daysPerWeek: 3, minutesPerSession: 60, equipment: null,
  templateId: null, weekdays: null, startWeekday: null, reminderTime: null,
};

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const ACTIVITY: { id: ActivityLevel; label: string; hint: string }[] = [
  { id: 'sedentary', label: 'Mostly seated', hint: 'Desk job, little walking' },
  { id: 'light', label: 'Lightly active', hint: 'On your feet some of the day' },
  { id: 'moderate', label: 'Active', hint: 'Walking a lot or a physical job' },
  { id: 'active', label: 'Very active', hint: 'Hard physical work most days' },
];
const TIMES = ['06:30', '07:30', '12:30', '17:30', '18:30', '19:30'];

const fmtDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const fmtKcal = (n: number) => n.toLocaleString('en-US');

export function Flow() {
  const { app, finishOnboarding, setUnits } = useAppState();
  const sync = useSyncStatus();
  const [useServer, setUseServer] = useState(false);
  const insets = useSafeAreaInsets();
  const [i, setI] = useState(0);
  const [d, setD] = useState<Full>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const today = useMemo(() => localDate(new Date()), []);
  const patch = (p: Partial<Full>) => setD((x) => ({ ...x, ...p }));
  const steps = useMemo(() => (getHealthBridge() ? [...STEPS] : STEPS.filter((s) => s !== 'health')), []);
  const step: StepId = steps[i]!;
  const derived = derive(d, today);

  const forDays = templates.filter((t) => t.daysPerWeek === d.daysPerWeek);
  const template = templates.find((t) => t.id === d.templateId) ?? null;
  const weekdays = d.weekdays ?? template?.weekdays ?? [];
  const todayWeekday = weekdayOf(today);
  const start = d.startWeekday !== null && weekdays.includes(d.startWeekday) ? d.startWeekday : weekdays.length ? firstSessionWeekday(weekdays, todayWeekday) : 0;

  const goalOk =
    d.goal === 'maintain' ||
    (paceOptions(d.goal ?? 'lose', d.weightKg).includes(d.paceKgPerWeek) && ((d.goal === 'lose' && d.goalWeightKg < d.weightKg) || (d.goal === 'gain' && d.goalWeightKg > d.weightKg)));
  const canContinue: Record<StepId, boolean> = {
    where: !useServer || sync.state !== 'off',
    health: true,
    about: d.sex !== null,
    goal: d.goal !== null && goalOk,
    targets: derived !== null,
    training: d.equipment !== null,
    program: template !== null && weekdays.length === template.daysPerWeek,
    reminders: true,
  };

  const finish = async () => {
    if (!derived || !template || d.sex === null || d.goal === null || d.equipment === null) return;
    const answers: Answers = {
      sex: d.sex, ageYears: d.ageYears, heightCm: d.heightCm, weightKg: d.weightKg,
      goal: d.goal, goalWeightKg: d.goal === 'maintain' ? null : d.goalWeightKg, paceKgPerWeek: d.goal === 'maintain' ? 0 : Number(derived.target.appliedPace.toFixed(2)),
      activity: d.activity, kcalTarget: derived.kcal, proteinG: derived.protein,
      experience: d.experience, daysPerWeek: d.daysPerWeek, minutesPerSession: d.minutesPerSession, equipment: d.equipment,
      templateId: template.id, weekdays, startWeekday: start, reminderTime: d.reminderTime,
    };
    setSaving(true);
    setError(null);
    try {
      await saveOnboarding(app.store, answers, today, Date.now());
      scheduleHealthSync(app); // writes the first weigh-in out, and reads what Health Connect already holds
      finishOnboarding();
    } catch (e) {
      setSaving(false);
      setError(e instanceof Error ? e.message : 'Could not save. Try again.');
    }
  };

  const next = () => (i === steps.length - 1 ? finish() : setI(i + 1));

  return (
    <KeyboardFrame>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 20, gap: 14 }}>
        <View style={{ flexDirection: 'row', gap: 6 }} accessibilityLabel={`Step ${i + 1} of ${steps.length}`}>
          {steps.map((s, k) => (
            <View key={s} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: k <= i ? color.lime : color.limeTrack }} />
          ))}
        </View>
        <View style={{ height: 28, justifyContent: 'center' }}>
          {i > 0 ? (
            <Pressable accessibilityRole="button" onPress={() => setI(i - 1)} hitSlop={12} style={{ alignSelf: 'flex-start' }}>
              <T v="strong" style={{ fontSize: 14, color: color.muted2 }}>‹ Back</T>
            </Pressable>
          ) : null}
        </View>
      </View>

      <FormScroll contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, gap: 16 }}>
        <Rise key={step}>
          {step === 'where' && (
            <Where
              useServer={useServer}
              setUseServer={setUseServer}
              connected={sync.state !== 'off'}
              server={sync.server}
              userName={sync.userName}
              onConnected={async () => {
                // A phone that was wiped or replaced: the server already holds the profile, so there is nothing to ask again.
                if (await isOnboarded(app.db)) {
                  setUnits((await loadSettings(app.db))?.units ?? 'metric');
                  finishOnboarding();
                }
              }}
            />
          )}
          {step === 'health' && <Health onWeight={(kg) => patch({ weightKg: kg })} />}
          {step === 'about' && <About d={d} patch={patch} />}
          {step === 'goal' && <GoalStep d={d} patch={patch} today={today} />}
          {step === 'targets' && derived && <Targets d={d} patch={patch} derived={derived} />}
          {step === 'training' && <Training d={d} patch={patch} />}
          {step === 'program' && <Program d={d} patch={patch} forDays={forDays} template={template} weekdays={weekdays} start={start} />}
          {step === 'reminders' && <Reminders d={d} patch={patch} />}
        </Rise>
      </FormScroll>

      <View style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 12, backgroundColor: color.nav, gap: 8 }}>
        {error ? <T v="muted" style={{ color: color.danger }}>{error}</T> : null}
        <Button label={i === steps.length - 1 ? (saving ? 'Saving…' : 'Start training') : 'Continue'} onPress={next} disabled={!canContinue[step] || saving} />
      </View>
    </KeyboardFrame>
  );
}

type P = { d: Full; patch: (p: Partial<Full>) => void };

const Heading = ({ title, sub }: { title: string; sub?: string }) => (
  <View style={{ gap: 6, marginBottom: 18 }}>
    <T v="title">{title}</T>
    {sub ? <T v="body">{sub}</T> : null}
  </View>
);
const Row = ({ children }: { children: React.ReactNode }) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>;
const Group = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <View style={{ gap: 8 }}>
    <T v="label">{label}</T>
    {children}
  </View>
);

function Where({ useServer, setUseServer, connected, server, userName, onConnected }: { useServer: boolean; setUseServer: (v: boolean) => void; connected: boolean; server: string | null; userName: string | null; onConnected: () => void }) {
  return (
    <View style={{ gap: 12 }}>
      <Heading title="Welcome to Kaizen" sub="Small steps, every week. First, where should your data live?" />
      <Card selected={!useServer} onPress={() => setUseServer(false)} disabled={connected}>
        <T v="strong">This phone</T>
        <T v="body" style={{ marginTop: 4 }}>Everything is stored on this device and works with no signal. You can connect a server later without losing anything.</T>
      </Card>
      <Card selected={useServer} onPress={() => setUseServer(true)}>
        <T v="strong">My server</T>
        <T v="body" style={{ marginTop: 4 }}>Sync across phones and keep a backup. Already have an account? Connect and your data comes back.</T>
      </Card>
      {useServer && connected ? (
        <Card selected>
          <T v="strong">Connected</T>
          <T v="body" style={{ marginTop: 4 }}>{userName} on {server}</T>
        </Card>
      ) : null}
      {useServer && !connected ? <ServerForm onConnected={onConnected} /> : null}
    </View>
  );
}

function About({ d, patch: set }: P) {
  // A changed body number makes typed-over targets stale, so they go back to the suggestion.
  const patch = (p: Partial<Full>) => set({ ...p, kcalOverride: null, proteinOverride: null });
  return (
    <View style={{ gap: 18 }}>
      <Heading title="About you" sub="Used only to estimate how much you burn. It stays on this phone." />
      <Group label="Sex">
        <Row>
          {(['male', 'female'] as Sex[]).map((s) => (
            <Chip key={s} label={s === 'male' ? 'Male' : 'Female'} selected={d.sex === s} onPress={() => patch({ sex: s })} />
          ))}
        </Row>
      </Group>
      <NumberField label="Age" value={d.ageYears} onChange={(n) => patch({ ageYears: n })} min={14} max={100} unit="years" />
      <NumberField label="Height" value={d.heightCm} onChange={(n) => patch({ heightCm: n })} min={100} max={250} unit="cm" />
      <NumberField label="Weight" value={d.weightKg} onChange={(n) => patch({ weightKg: n })} min={30} max={300} step={0.5} decimals={1} unit="kg" />
    </View>
  );
}

const GOALS: { id: Goal; label: string; hint: string }[] = [
  { id: 'lose', label: 'Lose fat', hint: 'Eat a little less, keep your strength' },
  { id: 'maintain', label: 'Maintain', hint: 'Stay where you are and get fitter' },
  { id: 'gain', label: 'Build muscle', hint: 'Eat a little more and train hard' },
];

function GoalStep({ d, patch, today }: P & { today: string }) {
  const pick = (g: Goal) => {
    const opts = paceOptions(g, d.weightKg);
    const pace = g === 'maintain' ? 0 : g === 'gain' ? 0.25 : opts.includes(0.5) ? 0.5 : opts[0]!;
    const goalWeightKg = g === 'lose' ? Math.max(30, d.weightKg - 5) : g === 'gain' ? Math.min(300, d.weightKg + 3) : d.weightKg;
    patch({ goal: g, paceKgPerWeek: pace, goalWeightKg, kcalOverride: null, proteinOverride: null });
  };
  const opts = d.goal ? paceOptions(d.goal, d.weightKg) : [];
  const wrongWay = d.goal === 'lose' ? d.goalWeightKg >= d.weightKg : d.goal === 'gain' ? d.goalWeightKg <= d.weightKg : false;
  const weeks = d.goal && d.goal !== 'maintain' && !wrongWay && d.paceKgPerWeek > 0 ? Math.ceil(Math.abs(d.goalWeightKg - d.weightKg) / d.paceKgPerWeek - 1e-9) : null;
  return (
    <View style={{ gap: 18 }}>
      <Heading title="Your goal" />
      <View style={{ gap: 10 }}>
        {GOALS.map((g) => (
          <Card key={g.id} selected={d.goal === g.id} onPress={() => pick(g.id)}>
            <T v="strong">{g.label}</T>
            <T v="body" style={{ marginTop: 2 }}>{g.hint}</T>
          </Card>
        ))}
      </View>
      {d.goal && d.goal !== 'maintain' ? (
        <>
          <NumberField label="Goal weight" value={d.goalWeightKg} onChange={(n) => patch({ goalWeightKg: n, kcalOverride: null })} min={30} max={300} step={0.5} decimals={1} unit="kg" />
          {wrongWay ? <T v="muted" style={{ color: color.danger }}>{d.goal === 'lose' ? 'A fat-loss goal needs a goal weight below your weight.' : 'A muscle-building goal needs a goal weight above your weight.'}</T> : null}
          {!opts.includes(d.paceKgPerWeek) ? <T v="muted" style={{ color: color.danger }}>Pick a pace that suits your weight.</T> : null}
          <Group label="Pace, kg per week">
            <Row>
              {opts.map((p) => (
                <Chip key={p} label={`${p}`} selected={d.paceKgPerWeek === p} onPress={() => patch({ paceKgPerWeek: p, kcalOverride: null })} />
              ))}
            </Row>
          </Group>
          {weeks !== null ? <T v="body">About {weeks} weeks, around {fmtDate(addDays(today, weeks * 7))}. Slow and steady keeps it.</T> : null}
        </>
      ) : null}
    </View>
  );
}

function Targets({ d, patch, derived }: P & { derived: NonNullable<ReturnType<typeof derive>> }) {
  const { target } = derived;
  return (
    <View style={{ gap: 18 }}>
      <Heading title="Your targets" sub="A starting point from the Mifflin–St Jeor formula. Change any number; it is your plan." />
      <Group label="How active are you day to day?">
        <View style={{ gap: 8 }}>
          {ACTIVITY.map((a) => (
            <Card key={a.id} selected={d.activity === a.id} onPress={() => patch({ activity: a.id, kcalOverride: null })} style={{ paddingVertical: 12 }}>
              <T v="strong" style={{ fontSize: 15 }}>{a.label}</T>
              <T v="muted">{a.hint}</T>
            </Card>
          ))}
        </View>
      </Group>
      <Card>
        <T v="label" style={{ color: color.lime }}>Maintenance</T>
        <T v="h2">{fmtKcal(derived.maintenance)} kcal a day</T>
        {d.goal !== 'maintain' ? (
          <T v="muted" style={{ marginTop: 4 }}>
            {target.clamped
              ? `Held at ${fmtKcal(target.kcal)} kcal, a safe floor, so this goes slower: about ${target.appliedPace.toFixed(2)} kg a week.`
              : `${d.goal === 'lose' ? '−' : '+'}${fmtKcal(Math.abs(target.kcal - derived.maintenance))} a day for ${d.paceKgPerWeek} kg a week.`}
          </T>
        ) : null}
        {derived.estimate ? <T v="muted">Goal weight around {fmtDate(derived.estimate)}.</T> : null}
      </Card>
      <NumberField label="Calories" value={derived.kcal} onChange={(n) => patch({ kcalOverride: n })} min={800} max={6000} step={50} unit="kcal" />
      <NumberField label="Protein" value={derived.protein} onChange={(n) => patch({ proteinOverride: n })} min={0} max={500} step={5} unit="g" />
      {d.kcalOverride !== null || d.proteinOverride !== null ? (
        <Button kind="secondary" label="Reset to suggested" onPress={() => patch({ kcalOverride: null, proteinOverride: null })} />
      ) : null}
    </View>
  );
}

const EQUIPMENT: { id: Equipment; label: string; hint: string }[] = [
  { id: 'gym', label: 'Full gym', hint: 'Barbells, machines and cables' },
  { id: 'dumbbells', label: 'Home dumbbells', hint: 'Dumbbells and a bench' },
  { id: 'bodyweight', label: 'Bodyweight only', hint: 'No equipment' },
];

function Training({ d, patch }: P) {
  return (
    <View style={{ gap: 18 }}>
      <Heading title="Your training" />
      <Group label="Experience">
        <Row>
          {(['beginner', 'intermediate', 'advanced'] as Experience[]).map((e) => (
            <Chip key={e} label={e[0]!.toUpperCase() + e.slice(1)} selected={d.experience === e} onPress={() => patch({ experience: e })} />
          ))}
        </Row>
      </Group>
      <Group label="Days a week">
        <Row>
          {[2, 3, 4, 5, 6].map((n) => (
            <Chip key={n} label={`${n}`} selected={d.daysPerWeek === n} onPress={() => patch({ daysPerWeek: n, templateId: null, weekdays: null, startWeekday: null })} />
          ))}
        </Row>
      </Group>
      <Group label="Minutes per session">
        <Row>
          {[30, 45, 60, 75, 90].map((n) => (
            <Chip key={n} label={`${n}`} selected={d.minutesPerSession === n} onPress={() => patch({ minutesPerSession: n })} />
          ))}
        </Row>
      </Group>
      <Group label="Equipment">
        <View style={{ gap: 8 }}>
          {EQUIPMENT.map((e) => (
            <Card key={e.id} selected={d.equipment === e.id} onPress={() => patch({ equipment: e.id })} style={{ paddingVertical: 12 }}>
              <T v="strong" style={{ fontSize: 15 }}>{e.label}</T>
              <T v="muted">{e.hint}</T>
            </Card>
          ))}
        </View>
      </Group>
    </View>
  );
}

function Program({ d, patch, forDays, template, weekdays, start }: P & { forDays: typeof templates; template: (typeof templates)[number] | null; weekdays: number[]; start: number }) {
  // Recommended first, then every other program type that fits this many days, in the order of programTypes.
  const rank = (id: string) => programTypes.findIndex((p) => p.id === id);
  const options = [...forDays].sort((a, b) => Number(b.recommended) - Number(a.recommended) || rank(a.type) - rank(b.type));
  const choose = (id: string) => {
    const t = templates.find((x) => x.id === id)!;
    patch({ templateId: id, weekdays: d.weekdays && d.weekdays.length === t.daysPerWeek ? d.weekdays : t.weekdays });
  };
  const toggleDay = (w: number) => {
    if (!template) return;
    const on = weekdays.includes(w);
    if (on) patch({ weekdays: weekdays.filter((x) => x !== w) });
    else if (weekdays.length < template.daysPerWeek) patch({ weekdays: [...weekdays, w].sort((a, b) => a - b) });
  };
  const order = template && weekdays.length === template.daysPerWeek ? assignWeekdays(weekdays, start) : [];
  const sessionOn = (w: number) => (order.indexOf(w) >= 0 ? template!.days[order.indexOf(w)]!.name : null);

  return (
    <View style={{ gap: 18 }}>
      <Heading title="Pick a split" sub={`Your ${d.daysPerWeek} days a week. You can change days later on the Train tab.`} />
      <View style={{ gap: 10 }}>
        {options.map((t) => (
          <Card key={t.id} selected={template?.id === t.id} onPress={() => choose(t.id)}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <T v="strong">{t.name}</T>
              {t.recommended ? (
                <View style={{ backgroundColor: color.lime, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
                  <T v="label" style={{ color: '#000000', fontFamily: font.bold }}>Recommended</T>
                </View>
              ) : null}
            </View>
            <T v="muted" style={{ marginTop: 4 }}>{t.days.map((x) => x.name).join(' · ')}</T>
            <T v="muted" style={{ marginTop: 4, fontSize: 12 }}>{programTypes.find((p) => p.id === t.type)?.blurb}</T>
          </Card>
        ))}
      </View>

      {template ? (
        <>
          <Group label={`Training days: pick ${template.daysPerWeek}`}>
            <Row>
              {DAY_NAMES.map((n, w) => (
                <Chip key={n} label={n} selected={weekdays.includes(w)} onPress={() => toggleDay(w)} />
              ))}
            </Row>
          </Group>
          {order.length ? (
            <>
              <Group label="First session on">
                <Row>
                  {[...weekdays].sort((a, b) => a - b).map((w) => (
                    <Chip key={w} label={DAY_NAMES[w]!} selected={start === w} onPress={() => patch({ startWeekday: w })} />
                  ))}
                </Row>
              </Group>
              <Card>
                <T v="label" style={{ marginBottom: 10 }}>Your week</T>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  {DAY_LETTERS.map((l, w) => {
                    const s = sessionOn(w);
                    return (
                      <View key={w} style={{ alignItems: 'center', gap: 6, width: 44 }}>
                        <T v="label">{l}</T>
                        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: s ? color.pinkTrack : color.surface2, alignItems: 'center', justifyContent: 'center' }}>
                          <T v="label" style={{ color: s ? color.pink : color.muted, fontSize: 11 }} numberOfLines={1}>{s ? s.split(' ')[0] : 'Rest'}</T>
                        </View>
                      </View>
                    );
                  })}
                </View>
              </Card>
            </>
          ) : (
            <T v="muted">Choose exactly {template.daysPerWeek} days to continue.</T>
          )}
        </>
      ) : null}
    </View>
  );
}

function Reminders({ d, patch }: P) {
  return (
    <View style={{ gap: 18 }}>
      <Heading title="Workout reminder" sub="One nudge on training days. Meal reminders stay off unless you turn them on later." />
      <Row>
        <Chip label="Off" selected={d.reminderTime === null} onPress={() => patch({ reminderTime: null })} />
        {TIMES.map((t) => (
          <Chip key={t} label={t} selected={d.reminderTime === t} onPress={() => { patch({ reminderTime: t }); void notificationsAllowed(true); }} />
        ))}
      </Row>
      <T v="muted">You can change this any time in Settings. The phone asks permission to send it the first time.</T>
    </View>
  );
}


function Health({ onWeight }: { onWeight: (kg: number) => void }) {
  const bridge = getHealthBridge()!;
  const [availability, setAvailability] = useState<'available' | 'update-required' | 'unavailable' | null>(null);
  const [granted, setGranted] = useState<Permission[]>([]);
  const [wanted, setWanted] = useState<Set<Permission>>(() => new Set(HEALTH_OPTIONS.filter((o) => o.perm !== 'read:history').map((o) => o.perm)));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    void bridge.status().then(async (s) => {
      setAvailability(s);
      if (s === 'available') setGranted(await bridge.granted());
    });
  }, [bridge]);

  const allow = async () => {
    setBusy(true);
    setNote(null);
    try {
      const now = await askPermissions(bridge, [...wanted], { onReturn: appReturns });
      setGranted(now);
      if (now.includes('read:weight')) {
        // Prefill your weight from the latest reading in the last 30 days.
        const readings = (await bridge.readSince('weight', Date.now() - 30 * 86_400_000)).flatMap((r) => (r.kind === 'weight' ? [r] : []));
        const latest = readings.sort((a, b) => b.time - a.time)[0];
        if (latest && latest.kg >= 30 && latest.kg <= 300) {
          onWeight(Number(latest.kg.toFixed(1)));
          setNote(`Your weight, ${latest.kg.toFixed(1)} kg, will be filled in on the next screen.`);
        }
      }
      if (now.length === 0) setNote('Nothing was allowed. You can try again from Settings later.');
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Could not ask for permission.');
    } finally {
      setBusy(false);
    }
  };

  const toggle = (p: Permission) =>
    setWanted((w) => {
      const n = new Set(w);
      n.has(p) ? n.delete(p) : n.add(p);
      return n;
    });

  return (
    <View style={{ gap: 14 }}>
      <Heading title="Health Connect" sub="Keep Kaizen in step with the rest of your health data. Every option is separate, and you can skip all of it." />
      {availability === 'unavailable' || availability === 'update-required' ? (
        <Card>
          <T v="strong">{availability === 'update-required' ? 'Health Connect needs an update' : 'Health Connect is not on this phone'}</T>
          <T v="body" style={{ marginTop: 4 }}>Install or update it from Google Play, then come back to this step later. You can continue without it.</T>
          <Button kind="secondary" label="Open Google Play" onPress={() => void Linking.openURL('market://details?id=com.google.android.apps.healthdata')} style={{ marginTop: 12 }} />
        </Card>
      ) : (
        <>
          {HEALTH_OPTIONS.map((o) => (
            <View key={o.perm} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 16, borderRadius: 18, backgroundColor: color.surface1 }}>
              <View style={{ flex: 1 }}>
                <T v="strong" style={{ fontSize: 15 }}>{o.label}</T>
                <T v="muted">{o.hint}</T>
              </View>
              {granted.includes(o.perm) ? (
                <T v="label" style={{ color: color.lime, fontFamily: font.bold }}>Allowed</T>
              ) : (
                <Switch accessibilityLabel={o.label} value={wanted.has(o.perm)} onValueChange={() => toggle(o.perm)} trackColor={{ true: color.lime, false: color.surface2 }} thumbColor={color.text} />
              )}
            </View>
          ))}
          <Button kind="secondary" label={busy ? 'Asking…' : 'Allow selected'} onPress={() => void allow()} disabled={busy || availability === null || wanted.size === 0} />
          {note ? <T v="muted">{note}</T> : null}
        </>
      )}
    </View>
  );
}
