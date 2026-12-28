import { exercises, type Equipment } from '@fitness/data';
import { addDays, localDate, weekdayOf, type Goal } from '@fitness/stats';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { BackHandler, Image, TextInput, useWindowDimensions, View, type ViewStyle } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, Ellipse, LinearGradient, Path, Stop } from 'react-native-svg';
import gearBodyweight from '../../assets/onboarding/gear-bodyweight.webp';
import gearDumbbells from '../../assets/onboarding/gear-dumbbells.webp';
import gearGym from '../../assets/onboarding/gear-gym.webp';
import goalGain from '../../assets/onboarding/goal-gain.webp';
import goalLose from '../../assets/onboarding/goal-lose.webp';
import goalMaintain from '../../assets/onboarding/goal-maintain.webp';
import welcome from '../../assets/onboarding/welcome.webp';
import { scheduleHealthSync } from '../health/runtime';
import { notificationsAllowed } from '../notifications/schedule';
import { loadSettings } from '../settings/db';
import { useAppState } from '../state';
import { ServerForm } from '../sync/ServerForm';
import { useSyncStatus } from '../sync/useSync';
import { FormScroll, KeyboardFrame, useScrollIntoViewOnFocus } from '../ui/Keyboard';
import { fmtWeight, kgToLb, toKg, weightLabel } from '../units/convert';
import { chosenTemplate, goalWeightFor, initial, PACES, problem, sessions, splitBlurb, splitName, splitOptions, startDay, targets, toAnswers, weeksToGoal, type Draft } from './plan';
import { isOnboarded, saveOnboarding, type Experience } from './save';
import { C, Check, Cta, Head, Icon, Label, Link, Logo, Option, Pair, Round, Sheet, SheetText, Small, SwitchCell, Tabs, Tap, Title, Tx, useSizes, type IconName } from './ui';

type Step = 'welcome' | 'goal' | 'training' | 'week' | 'targets' | 'review';
type SheetName = { is: 'split' | 'start' | 'time' | 'restore' } | { is: 'workout'; index: number };

const GOALS: { id: Goal; name: string; sub: string; image: number }[] = [
  { id: 'gain', name: 'Build muscle', sub: 'Build size and strength', image: goalGain },
  { id: 'lose', name: 'Lose fat', sub: 'Keep your strength', image: goalLose },
  { id: 'maintain', name: 'Stay fit', sub: 'Maintain your weight', image: goalMaintain },
];
const GEAR: { id: Equipment; name: string; image: number }[] = [
  { id: 'gym', name: 'Full gym', image: gearGym },
  { id: 'dumbbells', name: 'Dumbbells', image: gearDumbbells },
  { id: 'bodyweight', name: 'Bodyweight', image: gearBodyweight },
];
const LEVELS: { id: Experience; name: string; sub: string }[] = [
  { id: 'beginner', name: 'Beginner', sub: 'New to strength training' },
  { id: 'intermediate', name: 'Intermediate', sub: 'Comfortable with the basics' },
  { id: 'advanced', name: 'Advanced', sub: 'Experienced with structured plans' },
];
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const short = (weekday: number) => DAYS[weekday]!.slice(0, 3);
/** Every half hour from 05:00 to 22:30. */
const TIMES = Array.from({ length: 36 }, (_, i) => `${String(5 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
const clock12 = (t: string) => {
  const h = Number(t.slice(0, 2));
  return `${String(h % 12 || 12).padStart(2, '0')}:${t.slice(3)} ${h < 12 ? 'AM' : 'PM'}`;
};
const dayOfMonth = (iso: string) => Number(iso.slice(8));
const monthDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const nameOf = new Map(exercises.map((e) => [e.id, e.name]));

type P = { d: Draft; patch: (p: Partial<Draft>) => void };
type Open = (s: SheetName) => void;

export function Flow() {
  const { app, finishOnboarding, setUnits } = useAppState();
  const s = useSizes();
  const insets = useSafeAreaInsets();
  const today = useMemo(() => localDate(new Date()), []);
  const [step, setStep] = useState<Step>('welcome');
  const [d, setD] = useState<Draft>(initial);
  /** The answers as they were before "edit" on the last screen, so Back undoes the edit. Null when not editing. */
  const [before, setBefore] = useState<Draft | null>(null);
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const patch = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const closeSheet = useCallback(() => setSheet(null), []);

  const steps: Step[] = d.food ? ['goal', 'training', 'week', 'targets', 'review'] : ['goal', 'training', 'week', 'review'];
  const at = steps.indexOf(step);
  const go = (to: Step) => {
    setError(null);
    setStep(to);
  };
  const edit = (to: Step) => {
    setBefore(d);
    go(to);
  };

  const back = () => {
    if (before) {
      setD(before);
      setBefore(null);
      go('review');
    } else go(at > 0 ? steps[at - 1]! : 'welcome');
  };
  useEffect(() => {
    if (step === 'welcome') return; // the phone's back button leaves the app from here, as it should
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!saving) back();
      return true;
    });
    return () => sub.remove();
  });

  const finish = async () => {
    setSaving(true);
    setError(null);
    try {
      await saveOnboarding(app.store, toAnswers(d, today), today, Date.now());
      scheduleHealthSync(app);
      setUnits(d.units);
      finishOnboarding();
    } catch (e) {
      setSaving(false);
      setError(e instanceof Error ? e.message : 'Could not save. Try again.');
    }
  };

  const next = () => {
    if (step === 'review') return void finish();
    if (!before) return go(steps[at + 1]!);
    // Nutrition was just turned on from the last screen: its targets have to be asked now.
    if (step === 'goal' && d.food && !before.food) return go('targets');
    setBefore(null);
    go('review');
  };

  if (step === 'welcome') {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <Welcome onStart={() => go('goal')} onRestore={() => setSheet({ is: 'restore' })} />
        {sheet?.is === 'restore' ? (
          <Restore
            onClose={closeSheet}
            onConnected={async () => {
              // The server already holds the plan: nothing to ask. A new account has none yet, so carry on building one.
              if (await isOnboarded(app.db)) {
                setUnits((await loadSettings(app.db))?.units ?? 'metric');
                finishOnboarding();
              } else {
                closeSheet();
                go('goal');
              }
            }}
          />
        ) : null}
      </View>
    );
  }

  const blocked = saving || (step === 'week' && d.days.length < 2) || ((step === 'targets' || step === 'review') && problem(d) !== null);
  const cta = before ? 'Save changes' : step === 'review' ? (saving ? 'Saving…' : 'Open Today') : steps[at + 1] === 'review' ? 'Review my plan' : 'Continue';

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <KeyboardFrame transparent>
        <View style={{ marginTop: insets.top, height: s.nav, paddingHorizontal: s.pad, flexDirection: 'row', alignItems: 'center', gap: s.narrow ? 13 : 18 }}>
          <Round icon="back" label="Back" onPress={back} style={{ marginLeft: -3 }} />
          <View accessible accessibilityRole="progressbar" accessibilityLabel={`Step ${at + 1} of ${steps.length}`} style={{ flex: 1, flexDirection: 'row', gap: 5 }}>
            {steps.map((x, i) => <View key={x} style={{ flex: 1, height: 4, borderRadius: 5, backgroundColor: i <= at ? C.green : '#343437' }} />)}
          </View>
          <Tx size={14} ls={0.4} style={{ fontVariant: ['tabular-nums'] }} importantForAccessibility="no">{at + 1} <Tx size={14} ls={0.4} color="#8B8B90">/ {steps.length}</Tx></Tx>
        </View>

        <FormScroll key={step} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: s.pad, paddingBottom: s.h < 710 ? 22 : 8 }} showsVerticalScrollIndicator={false}>
          <Animated.View entering={FadeIn.duration(220)}>
            {step === 'goal' ? <GoalStep d={d} patch={patch} /> : null}
            {step === 'training' ? <Training d={d} patch={patch} /> : null}
            {step === 'week' ? <Week d={d} patch={patch} today={today} open={setSheet} /> : null}
            {step === 'targets' ? <Targets d={d} patch={patch} /> : null}
            {step === 'review' ? <Review d={d} today={today} edit={edit} /> : null}
          </Animated.View>
        </FormScroll>

        <Foot>
          {error ? <Tx size={13} color={C.error}>{error}</Tx> : null}
          <Cta label={cta} icon="arrow" onPress={next} disabled={blocked} />
        </Foot>
      </KeyboardFrame>

      {sheet?.is === 'split' ? (
        <Sheet title="Choose a split" onClose={closeSheet}>
          <SheetText>Options for {d.days.length} days with {GEAR.find((g) => g.id === d.equipment)!.name.toLowerCase()}.</SheetText>
          <View style={{ gap: s.stack }}>
            {splitOptions(d).map((t) => (
              <Option key={t.id} sheet title={splitName(t)} tag={t.recommended ? 'Recommended' : undefined} sub={splitBlurb(t)} on={chosenTemplate(d)?.id === t.id} onPress={() => { patch({ split: t.id }); closeSheet(); }} />
            ))}
          </View>
        </Sheet>
      ) : null}
      {sheet?.is === 'start' ? (
        <Sheet title="Start training on" onClose={closeSheet}>
          <SheetText>Your other workouts will follow in order.</SheetText>
          <View style={{ gap: s.stack }}>
            {Array.from({ length: 7 }, (_, i) => addDays(today, i)).filter((x) => d.days.includes(weekdayOf(x))).map((date) => {
              const w = weekdayOf(date);
              return <Option key={w} sheet title={DAYS[w]!} sub={monthDay(date)} on={startDay(d, today) === w} onPress={() => { patch({ first: w }); closeSheet(); }} />;
            })}
          </View>
        </Sheet>
      ) : null}
      {sheet?.is === 'time' ? (
        <Sheet title="Remind me at" onClose={closeSheet}>
          <SheetText>On training days only.</SheetText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {TIMES.map((t) => {
              const on = t === d.reminderTime;
              return (
                <Tap key={t} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => { patch({ reminderTime: t }); closeSheet(); }} style={{ flexBasis: '30%', flexGrow: 1, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 1.5 : 1, borderColor: on ? C.green : 'transparent', backgroundColor: on ? '#1B2111' : '#242427' }}>
                  <Tx bold size={15} color={on ? C.green : C.text}>{clock12(t)}</Tx>
                </Tap>
              );
            })}
          </View>
        </Sheet>
      ) : null}
      {sheet?.is === 'workout' ? <Workout d={d} today={today} index={sheet.index} onClose={closeSheet} /> : null}
    </View>
  );
}

/** The bottom of every screen: content scrolls under its soft top edge. */
function Foot({ children }: { children: ReactNode }) {
  const s = useSizes();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: s.short ? 7 : 12, paddingHorizontal: s.pad, paddingBottom: Math.max(insets.bottom, 15) + 9, gap: 6, experimental_backgroundImage: 'linear-gradient(rgba(11,11,12,0) 0px, rgb(11,11,12) 10px)' }}>
      {children}
    </View>
  );
}

function Welcome({ onStart, onRestore }: { onStart: () => void; onRestore: () => void }) {
  const s = useSizes();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const sync = useSyncStatus();
  const h1 = s.narrow ? s.w * 0.128 : Math.min(64, Math.max(44, Math.min(s.w * 0.139, s.h * 0.0685)));
  const ls = s.short ? -2.4 : -3;
  return (
    <>
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: window.height * (s.h < 595 ? 0.6 : 0.61), overflow: 'hidden', backgroundColor: '#000000', opacity: s.h < 595 ? 0.68 : 1 }}>
        <Image source={welcome} accessible={false} fadeDuration={0} style={{ position: 'absolute', bottom: 0, left: 0, width: s.w, height: (s.w * 1402) / 1122 }} />
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, experimental_backgroundImage: 'linear-gradient(rgba(11,11,12,0) 67%, rgb(11,11,12) 100%)' }} />
      </View>
      <View style={{ flex: 1, paddingTop: insets.top + (s.h < 780 ? 13 : 22), paddingHorizontal: s.pad, paddingBottom: s.tiny ? 0 : 8 }}>
        <Logo size={s.tiny ? 20 : 25} />
        <View style={{ marginTop: 'auto', paddingBottom: s.tiny ? 0 : 5 }}>
          <Title size={h1} lh={0.98} ls={ls}>Small steps.</Title>
          <Title size={h1} lh={0.98} ls={ls} color={C.green}>Real progress.</Title>
          <Tx size={s.tiny ? 14 : 16} lh={1.46} ls={-0.2} color="#C1C1C4" style={{ maxWidth: 350, marginTop: s.tiny ? 8 : s.h < 780 ? 13 : 17 }}>Build a weekly workout plan and track your nutrition in one place.</Tx>
        </View>
      </View>
      <Foot>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginBottom: s.tiny ? 3 : 9 }}>
          <Icon name="lock" size={15} color="#BBBCC0" />
          <Tx size={13} color="#BBBCC0" numberOfLines={1}>{sync.state === 'off' ? 'On this device by default' : `Signed in as ${sync.userName ?? 'you'}`}</Tx>
        </View>
        <Cta label="Build my plan" icon="arrow" onPress={onStart} />
        <Tap onPress={onRestore} style={{ padding: s.tiny ? 9 : 12, marginTop: 2, alignItems: 'center' }}><Tx bold size={14}>Connect my server</Tx></Tap>
      </Foot>
    </>
  );
}

function Restore({ onClose, onConnected }: { onClose: () => void; onConnected: () => void }) {
  const sync = useSyncStatus();
  // Signed in earlier with an account that had no plan. Read once: signing in here must not swap the form away mid-sync.
  const [already] = useState(sync.state !== 'off');
  return (
    <Sheet title="Connect your server" onClose={onClose}>
      {already ? (
        <>
          <SheetText>You are signed in as {sync.userName} on {sync.server}. If your plan is there it comes back; if not, build one now and it is saved there too.</SheetText>
          <Cta label="Continue" onPress={onConnected} />
        </>
      ) : (
        <>
          <SheetText>Sign in or join with an invite. If your account already has a plan, it comes back to this phone; if not, you build one next.</SheetText>
          <ServerForm look="onboarding" onConnected={onConnected} />
        </>
      )}
    </Sheet>
  );
}

const fill: ViewStyle = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 };

/** A photo that fades into the card on its left: `fade` is a gradient of the card's own colour over it. */
const CardPhoto = ({ image, fade }: { image: number; fade: string }) => (
  <>
    <View style={fill}><Image source={image} accessible={false} fadeDuration={0} resizeMode="stretch" style={{ width: '100%', height: '100%' }} /></View>
    <View style={{ ...fill, experimental_backgroundImage: fade }} />
  </>
);

function GoalStep({ d, patch }: P) {
  const s = useSizes();
  const pick = (goal: Goal) => goal !== d.goal && patch({ goal, goalKg: goalWeightFor(goal, d.weightKg), kcal: null, protein: null });
  return (
    <>
      <Head title="Pick your goal" sub="What do you want to focus on first?" />
      <View accessibilityRole="radiogroup" style={{ gap: s.stack }}>
        {GOALS.map((g) => {
          const on = g.id === d.goal;
          const bg = on ? '27,33,17' : '16,16,17';
          return (
            <Tap key={g.id} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${g.name}. ${g.sub}`} onPress={() => pick(g.id)} style={{ height: s.goal, borderRadius: 19, borderWidth: on ? 1.5 : 1, borderColor: on ? C.green : '#343438', backgroundColor: `rgb(${bg})`, overflow: 'hidden', justifyContent: 'center', paddingVertical: s.narrow ? 9 : 14, paddingHorizontal: s.narrow ? 12 : 18 }}>
              <CardPhoto image={g.image} fade={`linear-gradient(90deg, rgb(${bg}) 21%, rgba(${bg},0.867) 32%, rgba(${bg},0) 75%)`} />
              <Check on={on} />
              <Tx bold size={s.tiny ? 18 : s.narrow ? 19 : 21} ls={-0.75} style={{ marginTop: s.narrow ? 4 : 10 }}>{g.name}</Tx>
              <Small size={s.narrow ? 12 : 12.5} color="#C1C2C4" style={{ marginTop: 1, maxWidth: s.narrow ? '53%' : s.tiny ? '59%' : undefined }}>{g.sub}</Small>
            </Tap>
          );
        })}
      </View>
      <SwitchCell icon="food" title="Track nutrition too" sub={d.food ? 'Set calorie and protein targets.' : 'Skip measurements and food goals.'} on={d.food} onPress={() => patch({ food: !d.food })} style={{ marginTop: s.spacer }} />
    </>
  );
}

function Training({ d, patch }: P) {
  const s = useSizes();
  return (
    <>
      <Head title="Training setup" sub="What do you have access to?" />
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: 9 }}>
        {GEAR.map((g) => {
          const on = g.id === d.equipment;
          return (
            <Tap key={g.id} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={g.name} onPress={() => patch({ equipment: g.id })} style={{ flex: 1, height: s.tile, borderRadius: 16, borderWidth: on ? 1.5 : 1.3, borderColor: on ? C.green : '#373738', backgroundColor: on ? '#1B2111' : C.card, overflow: 'hidden', alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 13 }}>
              <View style={{ position: 'absolute', top: '13%', bottom: '23%', left: '8%', right: '8%', overflow: 'hidden', justifyContent: 'center' }}>
                <Image source={g.image} accessible={false} fadeDuration={0} style={{ width: '100%', height: undefined, aspectRatio: 1 }} />
              </View>
              <View style={{ position: 'absolute', right: 9, top: 10 }}><Check on={on} size={18} /></View>
              <Tx bold size={s.narrow ? 12 : 14}>{g.name}</Tx>
            </Tap>
          );
        })}
      </View>
      <Label title="Experience" />
      <View accessibilityRole="radiogroup" style={{ gap: s.stack }}>
        {LEVELS.map((l, i) => {
          const on = l.id === d.experience;
          return (
            <Option key={l.id} title={l.name} sub={l.sub} on={on} onPress={() => patch({ experience: l.id })} left={
              <View style={{ width: 25, height: 21, flexDirection: 'row', alignItems: 'flex-end', gap: 3 }}>
                {[0, 1, 2].map((j) => <View key={j} style={{ width: 5, height: 8 + j * 6, borderRadius: 2, backgroundColor: i < j ? '#4C4C50' : on ? C.green : '#DEDEE2' }} />)}
              </View>
            } />
          );
        })}
      </View>
      <Label title="Session length"><Tx size={13} ls={-0.4} color={C.grey}>Minutes</Tx></Label>
      <Tabs label="Session length" value={d.minutes} options={[30, 45, 60, 75, 90]} onChange={(minutes) => patch({ minutes })} />
    </>
  );
}

function Week({ d, patch, today, open }: P & { today: string; open: Open }) {
  const s = useSizes();
  const [refused, setRefused] = useState(false);
  const list = sessions(d, today);
  const template = chosenTemplate(d);
  const enough = d.days.length >= 2 && template !== null;
  const tight = d.reminder; // one more row on the screen, so the rest moves closer, as in the design
  const toggleDay = (w: number) => patch({ days: d.days.includes(w) ? d.days.filter((x) => x !== w) : [...d.days, w] });
  const toggleReminder = async () => {
    if (d.reminder) return patch({ reminder: false });
    const ok = await notificationsAllowed(true).catch(() => false);
    setRefused(!ok);
    if (ok) patch({ reminder: true });
  };
  return (
    <>
      <Head title="Your week" sub="Pick 2 to 6 days. We’ll fit the workouts to them." gap={tight ? 13 : undefined} />
      <View style={{ flexDirection: 'row', gap: s.narrow ? 3 : 6 }}>
        {Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((date) => {
          const w = weekdayOf(date);
          const on = d.days.includes(w);
          return (
            <Tap key={date} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`${DAYS[w]}, ${monthDay(date)}`} disabled={!on && d.days.length === 6} onPress={() => toggleDay(w)} style={{ flex: 1, height: s.short ? 66 : 72, borderRadius: 14, gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? C.green : C.card }}>
              <Tx bold size={s.narrow ? 12 : 13} color={on ? '#121509' : '#CACACF'}>{short(w)}</Tx>
              <Tx bold size={18} color={on ? '#121509' : '#CACACF'}>{dayOfMonth(date)}</Tx>
            </Tap>
          );
        })}
      </View>
      {!enough ? <Tx size={13} color={C.error} style={{ marginTop: 9 }}>Select at least two training days to continue.</Tx> : (
        <>
          <Label title={`${d.days.length} workouts a week`} top={tight ? 9 : 1.7 * s.vh}><Link label="Change split" onPress={() => open({ is: 'split' })} /></Label>
          <View style={{ borderRadius: 19, backgroundColor: C.card, padding: 18, paddingBottom: 5 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <Title size={23} style={{ flexShrink: 1 }}>{splitName(template)}</Title>
              {template.recommended ? <Tx size={12} color={C.green}>Recommended</Tx> : null}
            </View>
            <View style={{ marginTop: 9 }}>
              {list.map((x, i) => (
                <Tap key={x.weekday} accessibilityLabel={`${DAYS[x.weekday]}, ${x.name}, ${d.minutes} minutes. See exercises`} onPress={() => open({ is: 'workout', index: i })} style={{ flexDirection: 'row', alignItems: 'center', gap: 13, paddingVertical: tight ? 8 : s.line, borderTopWidth: i ? 1 : 0, borderColor: C.edge }}>
                  <View style={{ minWidth: 43, borderRadius: 10, padding: 6, gap: 3, alignItems: 'center', backgroundColor: '#2B2B2E' }}>
                    <Tx bold size={10} lh={1.1} ls={1.3} color={C.green}>{short(x.weekday).toUpperCase()}</Tx>
                    <Tx bold size={16} lh={1.1}>{dayOfMonth(x.date)}</Tx>
                  </View>
                  <Tx bold size={16} style={{ flex: 1 }}>{x.name}</Tx>
                  <Tx size={14} color={C.grey}>{d.minutes} min</Tx>
                  <Icon name="next" size={16} />
                </Tap>
              ))}
            </View>
          </View>
          <Pair first height={tight ? 46 : 54} onPress={() => open({ is: 'start' })}>
            <Tx bold>First workout</Tx>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}><Tx bold color={C.grey}>{DAYS[list[0]!.weekday]}</Tx><Icon name="next" size={15} color={C.grey} /></View>
          </Pair>
        </>
      )}
      <SwitchCell icon="bell" title="Workout reminder" sub="Training days only" on={d.reminder} onPress={() => void toggleReminder()} compact={tight} style={{ marginTop: 9 }} />
      {d.reminder ? (
        <Pair first height={46} accessibilityLabel={`Reminder time, ${clock12(d.reminderTime)}. Change`} onPress={() => open({ is: 'time' })}>
          <Tx>Time</Tx>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 26, paddingRight: 4 }}><Tx bold color={C.green} style={{ fontVariant: ['tabular-nums'] }}>{clock12(d.reminderTime)}</Tx><Icon name="timer" size={16} width={2.2} /></View>
        </Pair>
      ) : null}
      {refused && !d.reminder ? <Small color={C.error} style={{ marginTop: 9 }}>Notifications are off for Kaizen. Allow them in your phone settings first.</Small> : null}
    </>
  );
}

function Workout({ d, today, index, onClose }: { d: Draft; today: string; index: number; onClose: () => void }) {
  const x = sessions(d, today)[index];
  if (!x) return null;
  return (
    <Sheet title={x.name} onClose={onClose} footer={<Cta label="Done" onPress={onClose} style={{ marginTop: 20 }} />}>
      <SheetText>{monthDay(x.date)} · {GEAR.find((g) => g.id === d.equipment)!.name} · {d.minutes} min</SheetText>
      <View style={{ gap: 10 }}>
        {x.exercises.map((e, i) => (
          <Pair key={e.exerciseId} first={i === 0}>
            <Tx color={C.green}>{String(i + 1).padStart(2, '0')}</Tx>
            <Tx style={{ flex: 1, textAlign: 'right' }}>{nameOf.get(e.exerciseId) ?? e.exerciseId}</Tx>
          </Pair>
        ))}
      </View>
    </Sheet>
  );
}

/** A number that can be typed over. `NaN` is reported while the field is empty or not a number. */
function Num({ label, value, unit, onChange, size = 25, style }: { label: string; value: string; unit?: string; onChange: (n: number) => void; size?: number; style?: object }) {
  const s = useSizes();
  const focus = useScrollIntoViewOnFocus();
  // The field keeps its own text while it is typed in: writing it back on each key loses fast typing. A new key shows a new value.
  const [typing, setTyping] = useState<string | null>(null);
  const shown = value === 'NaN' ? '' : value;
  const px = s.h < 815 && size === 25 ? 22 : size;
  return (
    <TextInput
      key={typing ?? shown}
      ref={focus.ref}
      onFocus={() => {
        setTyping(shown);
        focus.onFocus();
      }}
      accessibilityLabel={unit ? `${label}, ${unit}` : label}
      defaultValue={typing ?? shown} // must not change while typing: React Native writes a changed default into the field too
      onChangeText={(t) => onChange(t.trim() === '' ? NaN : Number(t.replace(',', '.')))}
      onBlur={() => setTyping(null)}
      selectTextOnFocus={typing === null} // off once focused: Android selects all again on the next layout, and the next key wipes the text
      keyboardType="decimal-pad"
      returnKeyType="done"
      maxLength={7}
      selectionColor={C.green}
      style={[{ flex: 1, minWidth: 0, padding: 0, height: Math.round(px * 1.3), fontFamily: 'DMSans_700Bold', fontSize: px, letterSpacing: -1, color: '#FFFFFF', includeFontPadding: false }, style]}
    />
  );
}

function NumBox({ label, unit, value, onChange, chart }: { label: string; unit: string; value: string; onChange: (n: number) => void; chart?: boolean }) {
  const s = useSizes();
  return (
    <View style={{ flex: 1, minWidth: 0, borderRadius: 16, paddingVertical: s.h < 815 ? 9 : 12, paddingHorizontal: s.narrow || s.h < 815 ? 12 : 14, ...(chart ? { backgroundColor: '#FFFFFF08', borderWidth: 1, borderColor: '#424437' } : { backgroundColor: C.card }) }}>
      <Tx size={13} color={chart ? '#CDED7B' : '#A9A9AF'}>{label}</Tx>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4, marginTop: s.h < 815 ? 4 : 7 }}>
        <Num label={label} value={value} unit={unit} onChange={onChange} />
        <Tx size={14} color="#A9A9AF">{unit}</Tx>
      </View>
    </View>
  );
}

function Targets({ d, patch }: P) {
  const s = useSizes();
  const t = targets(d);
  const wrong = problem(d);
  const unit = weightLabel(d.units);
  const top = s.h < 815 ? 10 : 1.7 * s.vh;
  const kg = (n: number) => (Number.isFinite(n) ? toKg(n, d.units) : NaN);
  const other = d.units === 'metric' ? 'imperial' : 'metric';
  return (
    <>
      <Head title="Your targets" sub="Edit these examples to match your own goals." gap={s.h < 815 ? 9 : undefined} />
      <Label title="Body weight" top={0}><Link label={`Use ${weightLabel(other)}`} onPress={() => patch({ units: other })} /></Label>
      <View style={{ borderRadius: 19, borderWidth: 1, borderColor: '#303229', padding: s.h < 815 ? 11 : 15, experimental_backgroundImage: 'linear-gradient(130deg, #22251B, #161719)' }}>
        <View key={d.units} style={{ flexDirection: 'row', gap: 10 }}>
          <NumBox chart label="Current" unit={unit} value={fmtWeight(d.weightKg, d.units)} onChange={(n) => patch({ weightKg: kg(n) })} />
          {d.goal === 'maintain' ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Tx style={{ textAlign: 'center' }}>Maintain weight</Tx></View>
          ) : <NumBox chart label="Goal" unit={unit} value={fmtWeight(d.goalKg, d.units)} onChange={(n) => patch({ goalKg: kg(n) })} />}
        </View>
        {/* The warning takes the graph's place and its height, so nothing moves while a number is typed. */}
        <View style={{ minHeight: s.vh * 8 + (s.h < 815 ? 12 : 21) + 15 * 1.38 }}>
          {wrong ? <Tx accessibilityLiveRegion="polite" size={13} color={C.error} style={{ marginTop: 9 }}>{wrong}</Tx> : <Graph d={d} />}
        </View>
      </View>
      {d.goal !== 'maintain' ? (
        <>
          <Label title="Weekly pace" top={top}><Tx size={13} ls={-0.4} color={C.grey}>{unit} / week</Tx></Label>
          <Tabs label="Weekly pace" value={d.paceKg} options={PACES} show={(p) => String(d.units === 'imperial' ? Number(kgToLb(p).toFixed(2)) : p)} onChange={(paceKg) => patch({ paceKg })} />
        </>
      ) : null}
      <Label title="Daily nutrition" top={top} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <NumBox label="Calories" unit="kcal" value={String(t.kcal)} onChange={(kcal) => patch({ kcal })} />
        <NumBox label="Protein" unit="g" value={String(t.protein)} onChange={(protein) => patch({ protein })} />
      </View>
      <View style={{ marginTop: 10, borderRadius: 16, backgroundColor: C.card, paddingVertical: s.h < 815 ? 9 : 12, paddingHorizontal: s.h < 815 ? 12 : 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Tx bold>Daily steps</Tx>
        <Num label="Daily steps" value={String(d.steps)} onChange={(steps) => patch({ steps })} size={18} style={{ flex: undefined, width: 105, textAlign: 'right' }} />
      </View>
    </>
  );
}

function Graph({ d }: { d: Draft }) {
  const s = useSizes();
  const [a, b] = d.goal === 'gain' ? [84, 15] : d.goal === 'lose' ? [15, 84] : [54, 54];
  const weeks = weeksToGoal(d);
  const line = `M8 ${a} L316 ${b}`;
  return (
    <>
      <View style={{ height: s.vh * 8, marginTop: s.h < 815 ? 8 : 14, marginBottom: s.h < 815 ? 4 : 7 }}>
        <Svg width="100%" height="100%" viewBox="0 0 324 100" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="wash" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#CCFF32" stopOpacity={0.29} />
              <Stop offset="1" stopColor="#CCFF32" stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Path d="M8 15H316M8 50H316M8 84H316M8 5V95M85 5V95M162 5V95M239 5V95M316 5V95" fill="none" stroke="#404037" strokeDasharray="3 4" />
          <Path d={`${line} V100H8Z`} fill="url(#wash)" />
          <Path d={line} fill="none" stroke={C.green} strokeWidth={2.5} />
          <Ellipse cx={8} cy={a} rx={5} ry={5} stroke={C.green} strokeWidth={3} fill="#171915" />
          <Ellipse cx={316} cy={b} rx={5} ry={5} stroke={C.green} strokeWidth={3} fill={C.green} />
        </Svg>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Tx size={14} color={C.grey}>Today</Tx>
        <Tx bold>{d.goal === 'maintain' ? 'Steady weight' : weeks === null ? 'No safe calorie cut' : `About ${weeks} week${weeks > 1 ? 's' : ''}`}</Tx>
      </View>
    </>
  );
}

function Review({ d, today, edit }: { d: Draft; today: string; edit: (to: Step) => void }) {
  const s = useSizes();
  const list = sessions(d, today);
  const first = list[0]!;
  const goal = GOALS.find((g) => g.id === d.goal)!;
  const t = targets(d);
  const rows: { icon: IconName; title: string; sub: string; to: Step }[] = [
    { icon: 'target', title: goal.name, sub: d.food ? 'Training and nutrition' : 'Training only', to: 'goal' },
    { icon: 'gym', title: GEAR.find((g) => g.id === d.equipment)!.name, sub: `${LEVELS.find((l) => l.id === d.experience)!.name} · ${d.minutes} min per session`, to: 'training' },
    { icon: 'calendar', title: splitName(chosenTemplate(d)!), sub: list.map((x) => short(x.weekday)).join(' · ') + (d.reminder ? ` at ${d.reminderTime}` : ''), to: 'week' },
  ];
  const stat = (label: string, value: string, unit: string, tint: string, i: number) => (
    <View key={label} style={{ flex: 1, minWidth: 0, borderLeftWidth: i ? 1 : 0, borderColor: C.edge, paddingLeft: i ? (s.narrow ? 8 : 13) : 0 }}>
      <Small color={tint} style={{ marginBottom: 5 }}>{label}</Small>
      <Tx bold size={s.narrow ? 18 : 22} ls={-0.8} numberOfLines={1} adjustsFontSizeToFit>{value}{unit ? <Tx size={14} ls={0} color="#BFBEC4"> {unit}</Tx> : null}</Tx>
    </View>
  );
  return (
    <>
      <Head title="Your plan is ready" sub="Review your choices before you start." />
      <View style={{ minHeight: s.short ? 116 : 126, borderRadius: 18, overflow: 'hidden', backgroundColor: '#151515', padding: 19, gap: 7, justifyContent: 'center', alignItems: 'flex-start' }}>
        <CardPhoto image={goal.image} fade="linear-gradient(90deg, rgb(21,21,21) 30%, rgba(21,21,21,0) 84%)" />
        <Tx bold size={11} ls={1.55} color={C.green}>FIRST WORKOUT</Tx>
        <Title size={27}>{first.name}</Title>
        <Small color="#D1D1D1" style={{ marginTop: 0 }}>{DAYS[first.weekday]}, {monthDay(first.date)} · {d.minutes} min</Small>
      </View>
      <Label title="Your routine" top={1.7 * s.vh} />
      <View style={{ borderRadius: 19, backgroundColor: C.card, paddingVertical: 3, paddingHorizontal: 16 }}>
        {rows.map((r, i) => (
          <Tap key={r.to} accessibilityLabel={`${r.title}. ${r.sub}. Edit`} onPress={() => edit(r.to)} style={{ flexDirection: 'row', alignItems: 'center', gap: 13, paddingVertical: s.short ? 8 : 10, borderTopWidth: i ? 1 : 0, borderColor: C.edge }}>
            <Icon name={r.icon} />
            <View style={{ flex: 1, minWidth: 0 }}><Tx bold size={16}>{r.title}</Tx><Small>{r.sub}</Small></View>
            <Icon name="edit" size={17} color={C.green} />
          </Tap>
        ))}
      </View>
      {d.food ? (
        <>
          <Label title="Daily targets" top={1.7 * s.vh}><Link label="Edit targets" onPress={() => edit('targets')} /></Label>
          <View style={{ borderRadius: 19, backgroundColor: C.card, paddingVertical: 13, paddingHorizontal: 16, flexDirection: 'row', gap: 6 }}>
            {stat('Calories', t.kcal.toLocaleString('en-US'), 'kcal', C.green, 0)}
            {stat('Protein', String(t.protein), 'g', C.blue, 1)}
            {stat('Steps', d.steps.toLocaleString('en-US'), '', C.rose, 2)}
          </View>
        </>
      ) : null}
    </>
  );
}
