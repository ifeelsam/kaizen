import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Vibration, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { useAppState } from '../state';
import { scheduleHealthSync } from '../health/runtime';
import { color, font } from '../theme';
import { Button } from '../ui/Button';
import { ExercisePicture } from '../ui/ExercisePicture';
import { Rise } from '../ui/Rise';
import { T } from '../ui/Text';
import { StatusBarShield } from '../ui/StatusBarShield';
import { clock, currentPosition, currentSetIndex, nextPosition, restLeftMs, totals } from '../workout/cursor';
import { addSet, discardWorkout, finishWorkout, getRest, loadSession, logSet, removeSet, setRest, swapExercise, type Rest, type SessionData } from '../workout/db';
import { swapCandidates, type SwapExercise } from '../exercise/swap';
import { cancelRestEnd, scheduleRestEnd, syncWorkoutReminders } from '../notifications/schedule';
import { SwapSheet } from '../ui/SwapSheet';
import { useUnits } from '../units/useUnits';
import { Glyph } from '../ui/Glyphs';

const CIRCUMFERENCE = 2 * Math.PI * 34;

export default function Workout() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const { app } = useAppState();
  const insets = useSafeAreaInsets();
  const u = useUnits();
  const [session, setSession] = useState<SessionData | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const [selectedSet, setSelectedSet] = useState<string | null>(null); // a set picked to correct or log late
  const [kg, setKg] = useState(0);
  const [reps, setReps] = useState(0);
  const [rest, setRestState] = useState<Rest | null>(null);
  const [restLen, setRestLen] = useState(90_000); // the current rest; the default lives in Settings
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [swapFor, setSwapFor] = useState<SwapExercise[] | null>(null);

  // Slide the workout down to get back to the app. It keeps running: the clock, the rest timer and every logged set are in the database.
  const nav = useNavigation();
  const { height: screenHeight } = useWindowDimensions();
  const slide = useSharedValue(0);
  const [atTop, setAtTop] = useState(true); // the drag only works from the top of the page; lower down it is a scroll
  const minimize = useCallback(() => {
    nav.setOptions({ animation: 'none' }); // the sheet is already out of sight: no second slide
    router.back();
  }, [nav]);
  const drag = Gesture.Pan()
    .enabled(atTop)
    .activeOffsetY(4) // only a downward drag takes over (and early, before the page's own scroll claims the touch)
    .failOffsetX([-30, 30])
    .onUpdate((e) => {
      slide.value = Math.max(0, e.translationY);
    })
    .onEnd((e) => {
      if (slide.value > 140 || e.velocityY > 1000) {
        slide.value = withTiming(screenHeight, { duration: 180 }, (finished) => {
          if (finished) scheduleOnRN(minimize);
        });
      } else {
        slide.value = withSpring(0, { damping: 22, stiffness: 240 });
      }
    });
  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: slide.value }],
    borderTopLeftRadius: Math.min(32, slide.value / 3),
    borderTopRightRadius: Math.min(32, slide.value / 3),
  }));

  const reload = useCallback(async () => {
    const s = await loadSession(app.db, sessionId);
    setSession(s);
    return s;
  }, [app, sessionId]);

  // Load the session, the saved rest timer and the default rest length. Everything is in the database, so this is also how a running workout comes back after the app was closed.
  useEffect(() => {
    void reload();
    void getRest(app.db).then(setRestState);
    void app.db.all<{ default_rest_s: number }>('SELECT default_rest_s FROM profile WHERE deleted = 0 LIMIT 1').then((r) => r[0] && setRestLen(r[0].default_rest_s * 1000));
  }, [app, reload]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const pos = session ? currentPosition(session.exercises, chosen) : null;
  const ex = session && pos !== null ? session.exercises.find((e) => e.position === pos)! : null;
  const setIdx = ex ? currentSetIndex(ex.sets, selectedSet) : -1;
  const set = ex && setIdx >= 0 ? ex.sets[setIdx]! : null;

  // Steppers start from the planned numbers; later sets start from the weight you just lifted.
  const draftKey = `${session?.id}:${pos}:${set?.id}`;
  useEffect(() => {
    if (!ex || !set) return;
    const prev = setIdx > 0 ? ex.sets[setIdx - 1] : undefined;
    // A set already logged shows what was logged; a new one starts from the weight just lifted.
    setKg(!set.done && prev?.done ? prev.weightKg : set.weightKg);
    setReps(set.reps);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the current set changes, not on every reload
  }, [draftKey]);

  const left = restLeftMs(rest, now);
  const resting = left > 0;
  const rang = useRef(false);
  useEffect(() => {
    if (rest && left === 0 && !rang.current) {
      rang.current = true;
      Vibration.vibrate(300); // with the app open; a notification (notifications/schedule.ts) covers the screen being off
      void setRest(app.db, null);
      setRestState(null);
    }
    if (left > 0) rang.current = false;
  }, [rest, left, app]);

  const startRest = async (ms: number) => {
    const r = { endAt: Date.now() + ms, totalMs: ms };
    await setRest(app.db, r);
    setRestState(r);
    setNow(Date.now());
    void scheduleRestEnd(r).catch(() => undefined);
  };
  const stopRest = async () => {
    await setRest(app.db, null);
    setRestState(null);
    void cancelRestEnd().catch(() => undefined);
  };
  const nudgeRest = async (delta: number) => {
    if (resting && rest) {
      const endAt = rest.endAt + delta;
      if (endAt <= Date.now()) return stopRest();
      const r = { endAt, totalMs: Math.max(rest.totalMs, endAt - Date.now()) };
      await setRest(app.db, r);
      setRestState(r);
      void scheduleRestEnd(r).catch(() => undefined);
    } else setRestLen((l) => Math.max(15_000, l + delta));
  };

  if (!session) return <View style={{ flex: 1, backgroundColor: color.bg }} />;
  const elapsedMs = (session.endedAt ?? now) - session.startedAt; // a reopened workout keeps its original length
  const t = totals(session.exercises);
  const allDone = t.done === t.total;
  const nextPos = pos !== null ? nextPosition(session.exercises, pos) : null;
  const next = nextPos !== null ? session.exercises.find((e) => e.position === nextPos)! : null;

  const logCurrent = async () => {
    if (!set || !ex || busy) return;
    setBusy(true);
    try {
      const wasDone = set.done;
      await logSet(app.store, set.id, { weightKg: kg, reps });
      const s = await reload();
      setSelectedSet(null);
      if (wasDone) return; // a correction: no rest, and stay where you are
      const n = totals(s.exercises);
      if (n.done < n.total) await startRest(restLen);
      else await stopRest();
      // that exercise is finished: move on to the next one that has sets left
      if (s.exercises.find((e) => e.position === ex.position)?.sets.every((x) => x.done)) setChosen(null);
    } finally {
      setBusy(false);
    }
  };

  const addAnotherSet = async () => {
    if (!ex || busy) return;
    const id = await addSet(app.db, app.store, session.id, ex.position);
    await reload();
    setSelectedSet(id);
  };

  const removeThisSet = () => {
    if (!set) return;
    Alert.alert(`Remove set ${setIdx + 1}?`, set.done ? 'It will no longer count toward your volume or records.' : 'It is taken out of this workout.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => void removeSet(app.store, set.id).then(reload).then(() => setSelectedSet(null)) },
    ]);
  };

  const openSwap = async () => {
    if (!session || !ex) return;
    if (ex.sets.some((x) => x.done)) return Alert.alert('Already started', 'You have logged a set of this exercise, so it cannot be swapped. Finish it, or add the other exercise another time.');
    setSwapFor(await swapCandidates(app.db, ex.exerciseId, session.exercises.map((e) => e.exerciseId)));
  };
  const doSwap = async (newId: string) => {
    if (!ex) return;
    setSwapFor(null);
    try {
      await swapExercise(app.db, app.store, sessionId, ex.position, newId);
      setSelectedSet(null);
      await reload();
    } catch (e) {
      Alert.alert('Could not swap', e instanceof Error ? e.message : 'Try again.');
    }
  };
  const pickExercise = (position: number) => {
    setChosen(position);
    setSelectedSet(null);
  };

  const finish = async () => {
    await finishWorkout(app.db, app.store, session.id);
    scheduleHealthSync(app);
    void syncWorkoutReminders(app.db).catch(() => undefined); // today is done: no reminder for it
    await stopRest();
    router.replace({ pathname: '/done', params: { sessionId: session.id } });
  };
  const confirmFinish = () => {
    if (allDone) return void finish();
    // A workout that was finished before and reopened cannot be thrown away from here: only a fresh one can.
    const fresh = session.endedAt === null;
    Alert.alert('Finish workout?', `${t.total - t.done} sets are not done.`, [
      { text: 'Keep going', style: 'cancel' },
      ...(fresh ? [{ text: 'Discard workout', style: 'destructive' as const, onPress: () => void discardWorkout(app.db, app.store, session.id).then(stopRest).then(() => router.replace('/(tabs)/train')) }] : []),
      { text: 'Finish', onPress: () => void finish() },
    ]);
  };

  const s = ex?.suggestion;
  const topLast = ex?.last?.[0];
  const totalMs = rest?.totalMs ?? restLen;
  const dash = CIRCUMFERENCE * (resting ? Math.max(0, Math.min(1, left / totalMs)) : 1);

  const stepper = (label: string, value: string, unit: string, down: () => void, up: () => void) => (
    <View style={{ flex: 1, borderRadius: 24, backgroundColor: color.surface1, paddingTop: 10, paddingHorizontal: 10, paddingBottom: 10, alignItems: 'center' }}>
      <T v="label" style={{ letterSpacing: 1, fontFamily: font.bold }}>{label.toUpperCase()}</T>
      <T v="title" style={{ fontSize: 46, lineHeight: 59, letterSpacing: -2, fontVariant: ['tabular-nums'] }}>
        {value}
        {unit ? <T v="muted" style={{ fontSize: 16 }}> {unit}</T> : null}
      </T>
      <View style={{ marginTop: 2, flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch' }}>
        {[['−', down, 'Less'], ['+', up, 'More']].map(([sign, fn, word]) => (
          <Pressable key={sign as string} accessibilityRole="button" accessibilityLabel={`${word} ${label.toLowerCase()}`} onPress={fn as () => void} style={({ pressed }) => ({ width: 52, height: 44, borderRadius: 22, backgroundColor: color.surface2, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.94 : 1 }] })}>
            <Glyph name={sign === '−' ? 'minus' : 'plus'} size={20} />
          </Pressable>
        ))}
      </View>
    </View>
  );

  return (
    <GestureDetector gesture={drag}>
    <Animated.View style={[{ flex: 1, backgroundColor: color.bg, overflow: 'hidden' }, sheetStyle]}>
      <StatusBarShield />
      <ScrollView onScroll={(e) => setAtTop(e.nativeEvent.contentOffset.y <= 1)} scrollEventThrottle={32} contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: 300 }}>
        <Rise>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Minimize workout" onPress={() => router.back()} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: color.surface1, alignItems: 'center', justifyContent: 'center' }}>
              <Glyph name="down" size={22} />
            </Pressable>
            <View style={{ alignItems: 'center' }}>
              <T v="strong" style={{ fontFamily: font.extrabold }}>{session.name}</T>
              <T v="muted" style={{ fontVariant: ['tabular-nums'] }}>{clock(elapsedMs)}</T>
            </View>
            <Pressable accessibilityRole="button" onPress={confirmFinish} style={{ height: 40, paddingHorizontal: 16, borderRadius: 20, borderWidth: 1, borderColor: '#3A3A3C', justifyContent: 'center' }}>
              <T v="strong" style={{ fontSize: 14 }}>Finish</T>
            </Pressable>
          </View>
          <View accessibilityLabel={`${session.exercises.filter((e) => e.sets.every((x) => x.done)).length} of ${session.exercises.length} exercises done`} style={{ marginTop: 12, flexDirection: 'row', gap: 5 }}>
            {session.exercises.map((e) => (
              <Pressable key={e.position} accessibilityRole="button" accessibilityLabel={`${e.name}${e.position === pos ? ', current' : ''}`} onPress={() => pickExercise(e.position)} hitSlop={{ top: 12, bottom: 12 }} style={{ flex: 1, justifyContent: 'center', height: 20 }}>
                <View style={{ height: e.position === pos ? 6 : 4, borderRadius: 3, backgroundColor: e.sets.every((x) => x.done) ? color.pink : color.surface2, borderWidth: e.position === pos ? 1 : 0, borderColor: color.text }} />
              </Pressable>
            ))}
          </View>
        </Rise>

        {ex && set ? (
          <Rise delay={80} key={ex.position}>
            <T v="title" style={{ marginTop: 16, fontSize: 28 }}>{ex.name}</T>
            <View style={{ marginTop: 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <T v="body" style={{ color: color.muted, flexShrink: 1 }}>Set {setIdx + 1} of {ex.sets.length} · {ex.repMin}–{ex.repMax} reps{set.done ? ' · logged' : ''}</T>
              {!ex.sets.some((x) => x.done) ? (
                <Pressable accessibilityRole="button" accessibilityLabel={`Swap ${ex.name} for another exercise`} onPress={() => void openSwap()} hitSlop={8} style={{ height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: color.surface2, justifyContent: 'center' }}>
                  <T v="strong" style={{ fontSize: 13 }}>Swap</T>
                </Pressable>
              ) : null}
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={`${ex.name}: how to do it`} onPress={() => router.push({ pathname: '/exercise', params: { id: ex.exerciseId } })} style={{ marginTop: 12, height: 172, borderRadius: 24, overflow: 'hidden', backgroundColor: color.surface1, borderWidth: 1, borderColor: color.surface2 }}>
              <ExercisePicture exerciseId={ex.exerciseId} iconSize={44} style={{ width: '100%', height: '100%', backgroundColor: color.surface1 }} />
              <View style={{ position: 'absolute', top: 12, right: 12, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.6)', borderWidth: 1.5, borderColor: color.lime, alignItems: 'center', justifyContent: 'center' }}>
                <T v="strong" style={{ color: color.lime, fontSize: 18, lineHeight: 22, fontFamily: font.extrabold }}>i</T>
              </View>
            </Pressable>
            {s?.kind === 'up' && topLast ? <Pill tone="up" text={`↑ Up from ${u.w(topLast.weightKg)} ${u.label}: you hit ${ex.repMax} reps`} /> : null}
            {s?.kind === 'down' && topLast ? <Pill tone="down" text={`↓ Lighter than last time: set 1 was ${topLast.reps} reps`} /> : null}
            {s?.kind === 'first' ? <Pill tone="down" text={`First time: find a weight you can do ${ex.repMin}+ reps with`} /> : null}

            <View style={{ marginTop: 12, flexDirection: 'row', gap: 10 }}>
              {stepper('Weight', u.w(kg), u.label, () => setKg((v) => Math.max(0, Number((v - u.step).toFixed(3)))), () => setKg((v) => Number((v + u.step).toFixed(3))))}
              {stepper('Reps', String(reps), '', () => setReps((v) => Math.max(0, v - 1)), () => setReps((v) => v + 1))}
            </View>

            <Button label={set.done ? `Update set ${setIdx + 1}` : `Done · set ${setIdx + 1}`} onPress={() => void logCurrent()} disabled={busy} style={{ marginTop: 10, height: 54, borderRadius: 27 }} />

            <View style={{ marginTop: 10, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {ex.sets.map((x, i) => {
                const now_ = i === setIdx;
                return (
                  <Pressable key={x.id} accessibilityRole="button" accessibilityLabel={`Set ${i + 1}${x.done ? `, ${u.w(x.weightKg)} ${u.label} for ${x.reps}` : ', not done'}`} accessibilityState={{ selected: now_ }} onPress={() => setSelectedSet(x.id)} style={{ flexBasis: '31%', flexGrow: 1, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: x.done ? color.lime : 'transparent', borderWidth: now_ ? 2 : x.done ? 0 : 1, borderColor: now_ ? color.text : color.surface2 }}>
                    <T v="label" style={{ color: x.done ? '#000000' : color.muted, opacity: 0.8, fontFamily: font.bold, fontSize: 11 }}>SET {i + 1}</T>
                    <T v="strong" style={{ fontSize: 14, fontFamily: font.extrabold, color: x.done ? '#000000' : now_ ? color.text : color.muted }}>{x.done ? `${u.w(x.weightKg)}×${x.reps}` : now_ ? 'now' : `${u.w(x.weightKg)}×${x.reps}`}</T>
                  </Pressable>
                );
              })}
              <Pressable accessibilityRole="button" accessibilityLabel="Add a set" onPress={() => void addAnotherSet()} style={{ flexBasis: '31%', flexGrow: 0, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderStyle: 'dashed', borderColor: '#3A3A3C' }}>
                <T v="strong" style={{ fontSize: 14, color: color.muted2 }}>+ Add set</T>
              </Pressable>
            </View>
            <Pressable accessibilityRole="button" onPress={removeThisSet} style={{ marginTop: 10, alignSelf: 'flex-start', paddingVertical: 8 }}>
              <T v="muted" style={{ color: color.muted2, fontFamily: font.semibold }}>Remove set {setIdx + 1}</T>
            </Pressable>
          </Rise>
        ) : (
          <Rise delay={80}>
            <T v="title" style={{ marginTop: 28 }}>All sets done</T>
            <T v="body" style={{ marginTop: 6 }}>Nice work. Finish to see how it went, or tap a bar above to review or correct an exercise.</T>
            <Button label="Finish workout" onPress={() => void finish()} style={{ marginTop: 16, height: 58, borderRadius: 29 }} />
          </Rise>
        )}

        {next ? (
          <Pressable accessibilityRole="button" onPress={() => pickExercise(next.position)} style={{ marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingLeft: 8, paddingRight: 16, borderRadius: 18, backgroundColor: color.surfaceDeep, borderWidth: 1, borderColor: '#1F1F21' }}>
            <ExercisePicture exerciseId={next.exerciseId} iconSize={16} style={{ width: 36, height: 36, borderRadius: 10 }} />
            <T v="label" style={{ fontFamily: font.bold }}>NEXT</T>
            <T v="strong" style={{ flex: 1, fontSize: 15 }} numberOfLines={1}>{next.name}</T>
            <T v="muted">{next.sets.length} × {next.repMin}–{next.repMax}</T>
          </Pressable>
        ) : null}
        {ex && next ? (
          <Pressable accessibilityRole="button" onPress={() => pickExercise(next.position)} style={{ marginTop: 10, alignSelf: 'flex-start', paddingVertical: 8 }}>
            <T v="muted" style={{ color: color.muted2, fontFamily: font.semibold }}>Skip {ex.name}</T>
          </Pressable>
        ) : null}
      </ScrollView>

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 16, paddingHorizontal: 20, paddingBottom: insets.bottom + 12, backgroundColor: '#141416', borderTopLeftRadius: 30, borderTopRightRadius: 30, borderTopWidth: 1, borderTopColor: color.surface2 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <View>
            <T v="label" style={{ letterSpacing: 1.2, fontFamily: font.bold }}>WORKOUT TIME</T>
            <T v="title" style={{ fontSize: 26, lineHeight: 33, fontVariant: ['tabular-nums'] }}>{clock(elapsedMs)}</T>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <T v="label" style={{ letterSpacing: 1.2, fontFamily: font.bold }}>SETS DONE</T>
            <T v="title" style={{ fontSize: 26, lineHeight: 33 }}>{t.done}<T v="muted" style={{ fontSize: 15 }}> / {t.total}</T></T>
          </View>
        </View>
        <View style={{ height: 1, backgroundColor: color.surface2, marginVertical: 14 }} />
        <View accessibilityRole="timer" accessibilityLabel={resting ? `Rest, ${clock(left)} left` : `Rest timer set to ${clock(restLen)}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ width: 76, height: 76, alignItems: 'center', justifyContent: 'center' }}>
            <Svg width={76} height={76} viewBox="0 0 80 80" style={{ position: 'absolute' }}>
              <Circle cx={40} cy={40} r={34} stroke={color.pinkTrack} strokeWidth={7} fill="none" />
              <Circle cx={40} cy={40} r={34} stroke={color.pink} strokeWidth={7} strokeLinecap="round" fill="none" strokeDasharray={`${dash} ${CIRCUMFERENCE}`} transform="rotate(-90 40 40)" />
            </Svg>
            <T v="strong" style={{ fontSize: 17, fontFamily: font.extrabold, fontVariant: ['tabular-nums'] }}>{clock(resting ? left : restLen)}</T>
          </View>
          <View style={{ flex: 1 }}>
            <T v="strong" style={{ fontSize: 15 }}>{resting ? 'Resting' : 'Rest timer'}</T>
            <T v="muted" style={{ marginTop: 2 }}>{resting && ex && set ? `Then ${u.w(kg)} ${u.label} × ${reps}` : 'Starts when you log a set'}</T>
            <View style={{ marginTop: 8, flexDirection: 'row', gap: 6 }}>
              <Mini label="−15 s" a11y="15 seconds less rest" onPress={() => void nudgeRest(-15_000)} />
              <Mini label="+15 s" a11y="15 seconds more rest" onPress={() => void nudgeRest(15_000)} />
              <Mini label={resting ? 'Skip' : 'Start'} accent onPress={() => void (resting ? stopRest() : startRest(restLen))} />
            </View>
          </View>
        </View>
      </View>
      <SwapSheet current={ex?.name ?? ''} candidates={swapFor} onPick={(id) => void doSwap(id)} onClose={() => setSwapFor(null)} />
    </Animated.View>
    </GestureDetector>
  );
}

function Pill({ tone, text }: { tone: 'up' | 'down'; text: string }) {
  return (
    <View style={{ marginTop: 10, alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: tone === 'up' ? '#1E2410' : color.surface2 }}>
      <T v="label" style={{ color: tone === 'up' ? color.lime : color.text, fontFamily: font.bold, fontSize: 13 }}>{text}</T>
    </View>
  );
}

function Mini({ label, a11y, onPress, accent }: { label: string; a11y?: string; onPress: () => void; accent?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={a11y ?? label} onPress={onPress} style={({ pressed }) => ({ flex: 1, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: accent ? color.pink : color.surface2, transform: [{ scale: pressed ? 0.96 : 1 }] })}>
      <T v="strong" style={{ fontSize: 14, color: accent ? '#000000' : color.text, fontFamily: accent ? font.extrabold : font.bold }}>{label}</T>
    </Pressable>
  );
}
