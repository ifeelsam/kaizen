import { sessionMinutes } from '@fitness/data';
import { localDate, resolveWeek, ringFraction, topMuscleShares, weekStartOf, weightedSets } from '@fitness/stats';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { useSyncStatus } from '../../sync/useSync';
import { Pressable, ScrollView, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { loadTargets } from '../../food/db';
import { useAppState } from '../../state';
import { useUnits } from '../../units/useUnits';
import { GearIcon } from '../../ui/GearIcon';
import { color, font } from '../../theme';
import { loadDay, type DayData } from '../../today/queries';
import { buildTimeline, type PlannedWorkout, type TimelineItem } from '../../today/timeline';
import { loadWeek } from '../../train/queries';
import { Rings } from '../../ui/Rings';
import { Rise } from '../../ui/Rise';
import { T } from '../../ui/Text';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { StatusBarShield } from '../../ui/StatusBarShield';
import type { ActiveWorkout } from '../../workout/active';
import { clock } from '../../workout/cursor';
import { discardWorkout, finishWorkout } from '../../workout/db';
import { elapsedAt, isStale, restLeftAt } from '../../workout/snapshot';
import { refreshActiveWorkout, useActiveWorkout } from '../../workout/useActive';
import { Glyph } from '../../ui/Glyphs';

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const steps = (n: number) => (n % 1000 === 0 ? `${n / 1000}k` : fmt(n));
const clockTime = (ms: number) => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/ ?[AP]M/i, '');
/** Workouts we have already asked about this run, so "finish or discard?" shows once. */
const asked = new Set<string>();
const SLOT_LABEL = { breakfast: 'Breakfast', lunch: 'Lunch', snack: 'Snack', dinner: 'Dinner' } as const;

export default function Today() {
  const { app } = useAppState();
  const u = useUnits();
  const insets = useSafeAreaInsets();
  const [now, setNow] = useState(() => Date.now());
  const [day, setDay] = useState<DayData | null>(null);
  const [targets, setTargets] = useState<{ kcal: number | null; protein: number | null; steps: number }>({ kcal: null, protein: null, steps: 5000 });
  const { active, at: activeAt } = useActiveWorkout();
  const [planned, setPlanned] = useState<(PlannedWorkout & { short: boolean; date: string }) | null>(null);

  const load = useCallback(async () => {
    const t = Date.now();
    const date = localDate(new Date(t));
    setNow(t);
    setDay(await loadDay(app.db, date));
    setTargets(await loadTargets(app.db));
    const week = await loadWeek(app.db, weekStartOf(date));
    const slot = week ? resolveWeek(week.weekStart, week.days, week.overrides).find((s) => s.date === date) : undefined;
    const d = slot?.dayId ? week!.days.find((x) => x.id === slot.dayId) : undefined;
    if (!week || !slot || !d || week.done[date]) return setPlanned(null);
    const muscles = topMuscleShares(weightedSets(d.exercises), 2).map((m) => m.muscle);
    setPlanned({ dayId: d.id, name: muscles.length ? `${d.name} · ${muscles.join(' and ')}` : d.name, sub: `${d.exercises.length} exercises · ${sessionMinutes(d.exercises)} min${slot.short ? ' (short)' : ''}`, short: slot.short, date });
  }, [app]);
  // Load when the tab opens (the first screen after onboarding is never "focused" afresh) and each time it gains focus.
  const { dataVersion, catchingUp, error: syncError } = useSyncStatus(); // a sync that brought in rows reloads the screen
  useEffect(() => void load(), [load, dataVersion]);
  useFocusEffect(useCallback(() => void load(), [load]));

  // A workout still running hours after anything was logged: ask once per app run what to do with it.
  const staleId = active && isStale(active.lastActivityAt, activeAt) ? active.snapshot.id : null;
  useEffect(() => {
    if (!staleId || asked.has(staleId)) return;
    asked.add(staleId);
    Alert.alert('Finish or discard?', 'A workout has been open for hours with nothing logged.', [
      { text: 'Keep it open', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => void discardWorkout(app.db, app.store, staleId).then(() => Promise.all([refreshActiveWorkout(), load()])) },
      { text: 'Finish', onPress: () => void finishWorkout(app.db, app.store, staleId).then(() => Promise.all([refreshActiveWorkout(), load()])) },
    ]);
  }, [staleId, app, load]);

  if (!day) return <View style={{ flex: 1, backgroundColor: color.bg }} />;
  // While a workout runs the screen is already refreshing every second, so the "now" marker keeps up with it.
  const clockNow = active ? Math.max(now, activeAt) : now;
  const date = new Date(clockNow);
  const totals = day.totals;
  const fr: [number, number, number] = [ringFraction(totals.kcal, targets.kcal), ringFraction(totals.protein, targets.protein), ringFraction(day.steps ?? 0, targets.steps)];
  const left = targets.kcal ? targets.kcal - totals.kcal : null;
  // The running workout, if it began today, goes in the day where it started; its time and progress come from the session itself.
  const snap = active?.snapshot ?? null;
  const startedToday = snap !== null && localDate(new Date(snap.startedAt)) === localDate(date);
  const activeName = snap ? (planned && planned.dayId === snap.programDayId ? planned.name : snap.name) : '';
  const timeline = buildTimeline({ now: clockNow, meals: day.meals, weighIns: day.weighIns, sessions: day.sessions, activities: day.activities, active: snap && startedToday ? { id: snap.id, at: snap.startedAt, name: activeName } : null, planned: snap ? null : planned, units: u.units });
  const pct = (f: number) => Math.round(f * 100);

  const stat = (name: string, tint: string, value: string, of: string) => (
    <View>
      <T v="label" style={{ color: tint, fontFamily: font.semibold }}>{name}</T>
      <T v="title" style={{ fontSize: 24, lineHeight: 31 }}>{value}<T v="muted" style={{ fontSize: 14 }}>{of}</T></T>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <StatusBarShield />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 150 }}>
        <Rise>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View>
              <T v="title">{date.toLocaleDateString('en-US', { weekday: 'long' })}</T>
              <T v="body" style={{ color: color.muted }}>{date.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}</T>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Settings" onPress={() => router.push('/settings')} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: color.surface1, alignItems: 'center', justifyContent: 'center' }}>
              <GearIcon />
            </Pressable>
          </View>
        </Rise>

        {catchingUp ? (
          <Pressable accessibilityRole="button" onPress={() => router.push('/server')} style={{ marginTop: 14, borderRadius: 18, backgroundColor: color.surface1, paddingHorizontal: 16, paddingVertical: 12, gap: 9 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
              <T v="strong" style={{ flexShrink: 1 }}>{syncError ? 'Your history is still on the server' : 'Bringing your history over'}</T>
              {!syncError && catchingUp.percent !== null ? <T v="muted" style={{ fontVariant: ['tabular-nums'] }}>{catchingUp.percent}%</T> : null}
            </View>
            {syncError ? (
              <T v="muted">{syncError.code === 'unauthorized' ? 'Sign in again to bring it over.' : 'Kaizen keeps trying. You can use the app meanwhile.'}</T>
            ) : catchingUp.percent === null ? null : (
              <View style={{ height: 4, borderRadius: 2, backgroundColor: color.surface2, overflow: 'hidden' }}>
                <View style={{ width: `${catchingUp.percent}%`, height: '100%', backgroundColor: color.lime }} />
              </View>
            )}
          </Pressable>
        ) : null}

        <View style={{ marginTop: 20, flexDirection: 'row', alignItems: 'center', gap: 22 }}>
          <Rings size={168} fractions={fr} label={`Calories ${pct(fr[0])} percent, protein ${pct(fr[1])} percent, steps ${pct(fr[2])} percent of today's targets`} />
          <Rise delay={250} style={{ gap: 14, flexShrink: 1 }}>
            {stat('Calories', color.lime, fmt(totals.kcal), targets.kcal ? ` / ${fmt(targets.kcal)}` : '')}
            {stat('Protein', color.blue, fmt(totals.protein), targets.protein ? ` / ${targets.protein} g` : ' g')}
            {stat('Steps', color.pink, day.steps === null ? '—' : fmt(day.steps), ` / ${steps(targets.steps)}`)}
          </Rise>
        </View>

        <Rise delay={350} style={{ marginTop: 24, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <T v="h2" style={{ fontSize: 19 }}>Your day</T>
          {left !== null ? <T v="muted">{left >= 0 ? `${fmt(left)} cal to go` : `${fmt(-left)} cal over`}</T> : null}
        </Rise>

        <View style={{ marginTop: 8 }}>
          <View style={{ position: 'absolute', left: 65, top: 10, bottom: 10, width: 2, backgroundColor: '#232326' }} />
          {timeline.map((item, i) => (
            <Row key={`${item.kind}-${i}`} item={item} now={clockNow} planned={planned} live={active} liveAt={activeAt} />
          ))}
        </View>
      </ScrollView>

      {snap ? null : <Rise delay={600} style={{ position: 'absolute', left: 16, right: 16, bottom: 16 }}>
        <View style={{ flexDirection: 'row', gap: 8, padding: 6, borderRadius: 28, backgroundColor: color.surface1, borderWidth: 1, borderColor: color.surface2 }}>
          <Pressable accessibilityRole="button" onPress={() => router.push('/log')} style={({ pressed }) => ({ flex: 2, height: 46, borderRadius: 23, backgroundColor: color.lime, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.97 : 1 }] })}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View style={{ marginTop: 2 }}><Glyph name="plus" size={16} stroke="#000000" width={2.8} /></View><T v="strong" style={{ color: '#000000', fontFamily: font.extrabold, fontSize: 15 }}>Log food</T></View>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => router.push('/weigh-in')} style={({ pressed }) => ({ flex: 1.2, height: 46, borderRadius: 23, backgroundColor: color.surface2, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.97 : 1 }] })}>
            <T v="strong" style={{ fontSize: 15 }}>Weigh in</T>
          </Pressable>
        </View>
      </Rise>}
    </View>
  );
}

function Row({ item, now, planned, live, liveAt }: { item: TimelineItem; now: number; planned: (PlannedWorkout & { short: boolean; date: string }) | null; live: ActiveWorkout | null; liveAt: number }) {
  const grid = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8 };
  const time = (ms: number) => <T v="muted" style={{ width: 46, textAlign: 'right', fontSize: 13 }}>{clockTime(ms)}</T>;
  const dot = (bg: string, ring?: string, size = 10) => (
    <View style={{ width: 24, alignItems: 'center' }}>
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: ring ? color.bg : bg, borderWidth: ring ? 2 : 0, borderColor: ring }} />
    </View>
  );

  if (item.kind === 'now') {
    return (
      <View style={{ ...grid, height: 28 }}>
        <View style={{ width: 46, borderRadius: 10, backgroundColor: color.text, alignItems: 'center' }}>
          <T v="label" style={{ color: '#000000', fontFamily: font.bold, lineHeight: 20 }}>{clockTime(now)}</T>
        </View>
        <View style={{ flex: 1, height: 2, borderRadius: 1, backgroundColor: color.text }} />
      </View>
    );
  }
  if (item.kind === 'workout-active') {
    return live ? <ActiveRow item={item} live={live} at={liveAt} /> : null;
  }
  if (item.kind === 'workout-done') {
    const range = `${clockTime(item.at)}${item.endedAt ? ` TO ${clockTime(item.endedAt)}` : ''}`;
    const chip = (text: string, hot = false) => (
      <View style={{ paddingVertical: 4, paddingHorizontal: 9, borderRadius: 10, backgroundColor: hot ? color.pinkTrack : color.surface2 }}>
        <T v="label" style={{ fontFamily: font.bold, color: hot ? color.pink : color.text }}>{text}</T>
      </View>
    );
    return (
      <View style={{ ...grid, alignItems: 'flex-start', marginVertical: 6 }}>
        <T v="muted" style={{ width: 46, textAlign: 'right', fontSize: 13, paddingTop: 16 }}>{clockTime(item.at)}</T>
        <View style={{ width: 24, alignItems: 'center', paddingTop: 16 }}>
          <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: color.pink, alignItems: 'center', justifyContent: 'center' }}>
            <Svg width={10} height={10} viewBox="0 0 24 24" fill="none" stroke="#000000" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round"><Path d="M5 12l5 5 9-10" /></Svg>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${item.name} workout done. See summary`}
          onPress={() => router.push({ pathname: '/done', params: { sessionId: item.id } })}
          style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingLeft: 16, paddingRight: 14, borderRadius: 20, backgroundColor: color.surface1, transform: [{ scale: pressed ? 0.98 : 1 }] })}
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            <T v="label" style={{ fontFamily: font.extrabold, letterSpacing: 0.9, color: color.muted }}>{`DONE · ${range}`}</T>
            <T v="strong" style={{ marginTop: 3, fontSize: 16 }} numberOfLines={1}>{item.name}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
              {chip(`${item.minutes} min`)}
              {chip(`${item.sets} ${item.sets === 1 ? 'set' : 'sets'}`)}
              {item.records > 0 ? chip(`${item.records} ${item.records === 1 ? 'record' : 'records'}`, true) : null}
            </View>
          </View>
          <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={color.muted} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><Path d="M9 6l6 6-6 6" /></Svg>
        </Pressable>
      </View>
    );
  }
  if (item.kind === 'workout-planned') {
    return (
      <View style={{ ...grid, marginVertical: 6 }}>
        <View style={{ width: 46 }} />
        <View style={{ width: 24, alignItems: 'center' }}>
          <View style={{ width: 14, height: 14, borderRadius: 7, borderWidth: 3, borderColor: color.pink, backgroundColor: color.bg }} />
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => planned && router.push({ pathname: '/preview', params: { dayId: planned.dayId, date: planned.date, short: planned.short ? '1' : '0' } })}
          style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingLeft: 16, paddingRight: 12, borderRadius: 20, backgroundColor: color.surface1, transform: [{ scale: pressed ? 0.98 : 1 }] })}
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            <T v="strong" numberOfLines={1}>{item.name}</T>
            <T v="muted" style={{ marginTop: 2 }}>{item.sub}</T>
          </View>
          <View style={{ height: 40, paddingHorizontal: 18, borderRadius: 20, backgroundColor: color.text, justifyContent: 'center' }}>
            <T v="strong" style={{ color: '#000000', fontSize: 14 }}>Start</T>
          </View>
        </Pressable>
      </View>
    );
  }
  if (item.kind === 'meal-prompt') {
    return (
      <View style={{ ...grid, height: 44 }}>
        <View style={{ width: 46 }} />
        {dot(color.bg, '#48484A')}
        <T v="body" style={{ flex: 1, fontSize: 15, color: color.muted }}>{SLOT_LABEL[item.slot]}</T>
        <Pressable accessibilityRole="button" accessibilityLabel={`Log ${item.slot}`} onPress={() => router.push({ pathname: '/log', params: { slot: item.slot } })} style={{ height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: color.surface2, justifyContent: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><View style={{ marginTop: 2 }}><Glyph name="plus" size={14} /></View><T v="strong" style={{ fontSize: 13 }}>Log</T></View>
        </Pressable>
      </View>
    );
  }
  const tint = item.kind === 'meal' ? color.lime : item.kind === 'activity' ? color.blue : '#48484A';
  return (
    <View style={{ ...grid, height: 40 }}>
      {time(item.at)}
      {dot(tint)}
      <T v="body" numberOfLines={1} style={{ flex: 1, fontSize: 15, color: color.text }}>{item.title}</T>
      <T v="strong" style={{ fontSize: 14, fontFamily: font.semibold }}>{item.value}</T>
    </View>
  );
}

/** The workout card while it runs: the clock, where you are, a bar per exercise, and Resume. */
function ActiveRow({ item, live, at }: { item: Extract<TimelineItem, { kind: 'workout-active' }>; live: ActiveWorkout; at: number }) {
  const s = live.snapshot;
  const t = Math.max(Date.now(), at);
  const left = restLeftAt(s, t);
  const label = s.rest && left > 0 ? `RESTING · ${clock(left)} LEFT` : `IN PROGRESS · ${clock(elapsedAt(s, t))}`;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginVertical: 6 }}>
      <T v="label" style={{ width: 46, textAlign: 'right', paddingTop: 16, fontFamily: font.bold, color: color.pink }}>{clockTime(item.at)}</T>
      <View style={{ width: 24, alignItems: 'center', marginTop: 18 }}>
        <Ping />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${item.name} workout in progress, exercise ${s.exerciseNumber} of ${s.exerciseCount}. Resume`}
        onPress={() => router.push({ pathname: '/workout', params: { sessionId: s.id } })}
        style={({ pressed }) => ({ flex: 1, minWidth: 0, paddingVertical: 14, paddingLeft: 16, paddingRight: 14, borderRadius: 20, backgroundColor: color.surface1, borderWidth: 1, borderColor: '#4A1C2B', transform: [{ scale: pressed ? 0.98 : 1 }] })}
      >
        <T v="label" style={{ fontFamily: font.extrabold, letterSpacing: 0.9, color: color.pink, fontVariant: ['tabular-nums'] }}>{label}</T>
        <T v="strong" style={{ marginTop: 3, fontSize: 16 }} numberOfLines={1}>{item.name}</T>
        <View style={{ marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T v="muted" style={{ fontSize: 13 }}>{`Exercise ${s.exerciseNumber} of ${s.exerciseCount}`}</T>
            <View style={{ marginTop: 8, flexDirection: 'row', gap: 4 }}>
              {s.segments.map((f, i) => (
                <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: color.surface2, overflow: 'hidden' }}>
                  <View style={{ width: `${Math.round(f * 100)}%`, height: 4, backgroundColor: color.pink }} />
                </View>
              ))}
            </View>
          </View>
          <View style={{ height: 40, paddingLeft: 12, paddingRight: 16, borderRadius: 20, backgroundColor: color.pink, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Svg width={12} height={12} viewBox="0 0 24 24" fill="#000000"><Path d="M7 4l13 8-13 8z" /></Svg>
            <T v="strong" style={{ color: '#000000', fontFamily: font.extrabold, fontSize: 14 }}>Resume</T>
          </View>
        </View>
      </Pressable>
    </View>
  );
}

/** A pink dot with a ring that spreads out from it: the sign that something is happening now. */
function Ping() {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }), -1, false);
  }, [p]);
  const ring = useAnimatedStyle(() => ({ opacity: 0.55 * (1 - p.value), transform: [{ scale: 1 + 1.4 * p.value }] }));
  return (
    <View style={{ width: 12, height: 12 }}>
      <Animated.View style={[{ position: 'absolute', width: 12, height: 12, borderRadius: 6, backgroundColor: color.pink }, ring]} />
      <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: color.pink }} />
    </View>
  );
}
