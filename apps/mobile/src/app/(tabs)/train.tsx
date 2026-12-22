import { sessionMinutes, trimExercises } from '@fitness/data';
import { moveToToday, resolveWeek, restTodayShift, setShort, swapSlots, swapWithNext, topMuscleShares, weightedSets, type Slot } from '@fitness/stats';
import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import { useAppState } from '../../state';
import { useUnits } from '../../units/useUnits';
import { color, font } from '../../theme';
import { cap, DOW, dayLabel, shortName, swapMessage } from '../../train/format';
import { commitSlots } from '../../train/queries';
import { useWeek } from '../../train/useWeek';
import { reopenWorkout } from '../../workout/db';
import { startWorkoutAsking } from '../../workout/startFlow';
import { WeekStrip, type Cell } from '../../train/WeekStrip';
import { Button } from '../../ui/Button';
import { Glyph } from '../../ui/Glyphs';
import { Rise } from '../../ui/Rise';
import { T } from '../../ui/Text';
import { StatusBarShield } from '../../ui/StatusBarShield';
import { Toast } from '../../ui/Toast';
import { syncWorkoutReminders } from '../../notifications/schedule';

interface ToastState {
  message: string;
  /** The days as they were, written back by Undo. */
  previous: Slot[];
}

export default function Train() {
  const { app } = useAppState();
  const u = useUnits();
  const insets = useSafeAreaInsets();
  const { today, data, active, refresh } = useWeek();
  const [picked, setPicked] = useState<string | null>(null); // a date; null = today
  const [toast, setToast] = useState<ToastState | null>(null);
  const [busy, setBusy] = useState(false);

  const week = useMemo(() => (data ? resolveWeek(data.weekStart, data.days, data.overrides) : []), [data]);
  const hideToast = useCallback(() => setToast(null), []);

  if (data === undefined) return <View style={{ flex: 1, backgroundColor: color.bg }} />;
  if (data === null) {
    return (
      <View style={{ flex: 1, backgroundColor: color.bg, padding: 20, paddingTop: insets.top + 12 }}>
        <T v="title">Train</T>
        <T v="body" style={{ marginTop: 8, marginBottom: 20 }}>No program yet.</T>
        <Button label="Choose a program" onPress={() => router.push('/programs')} />
      </View>
    );
  }

  const dayOf = (s: Slot) => data.days.find((d) => d.id === s.dayId) ?? null;
  const nameOf = (s: Slot) => dayOf(s)?.name ?? null;
  const selIdx = Math.max(0, week.findIndex((s) => s.date === (picked ?? today)));
  const sel = week[selIdx]!;
  const selDay = dayOf(sel);
  const isToday = sel.date === today;
  const past = sel.date < today;
  const done = data.done[sel.date];
  const missed = past && selDay !== null && !done;

  const cells: Cell[] = week.map((s) => ({ date: s.date, label: s.dayId ? shortName(nameOf(s)!) : 'Rest', rest: s.dayId === null, done: !!data.done[s.date], key: `${s.dayId}:${s.short}` }));
  const total = week.filter((s) => s.dayId !== null || data.done[s.date]).length;
  const doneCount = week.filter((s) => data.done[s.date]).length;

  const run = async (changed: Slot[] | null, message: string | null, select?: string) => {
    if (!changed || changed.length === 0 || busy) return;
    setBusy(true);
    try {
      const previous = changed.map((c) => week.find((s) => s.date === c.date)!);
      await commitSlots(app.db, app.store, changed);
      void syncWorkoutReminders(app.db).catch(() => undefined); // the plan moved: so do the reminders
      await refresh();
      if (select) setPicked(select);
      setToast(message ? { message, previous } : null);
    } finally {
      setBusy(false);
    }
  };
  const undo = async () => {
    if (!toast || busy) return;
    setBusy(true);
    try {
      await commitSlots(app.db, app.store, toast.previous);
      void syncWorkoutReminders(app.db).catch(() => undefined);
      await refresh();
      setToast(null);
    } finally {
      setBusy(false);
    }
  };
  const swap = (a: number, b: number) => {
    const changed = swapSlots(week, a, b, today);
    return run(changed, changed.length ? swapMessage({ date: week[a]!.date, name: nameOf(week[a]!) }, { date: week[b]!.date, name: nameOf(week[b]!) }) : null, week[b]!.date);
  };
  const todayIdx = week.findIndex((s) => s.date === today);
  const resuming = isToday && active !== null && active.date === today && active.programDayId === sel.dayId;
  const preview = () => router.push({ pathname: '/preview', params: { dayId: sel.dayId!, date: sel.date, short: sel.short ? '1' : '0' } });
  const editDone = async (sessionId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await reopenWorkout(app.db, app.store, sessionId);
      router.push({ pathname: '/workout', params: { sessionId } });
    } catch (e) {
      setToast({ message: e instanceof Error ? e.message : 'Could not reopen the workout.', previous: [] });
    } finally {
      setBusy(false);
    }
  };
  const start = async () => {
    if (busy || !sel.dayId) return;
    setBusy(true);
    try {
      const sessionId = await startWorkoutAsking(app.db, app.store, { dayId: sel.dayId, date: sel.date, short: sel.short });
      if (sessionId) router.push({ pathname: '/workout', params: { sessionId } });
    } finally {
      setBusy(false);
    }
  };

  // Hero card
  const exercises = selDay ? (sel.short && isToday ? trimExercises(selDay.exercises, 30) : selDay.exercises) : [];
  const chips = topMuscleShares(weightedSets(exercises), 3);
  let label = dayLabel(sel.date, today);
  let labelColor: string = color.pink;
  let name = selDay?.name ?? 'Rest day';
  let meta = '';
  if (done) {
    label += ' · DONE';
    meta = `${done.minutes} min · ${u.vol(done.volumeKg)} ${u.label}`;
  } else if (!selDay) {
    labelColor = color.muted;
    name = past ? 'Rested' : 'Rest day';
    meta = past ? 'Recovery counts too.' : 'Nothing to lift. A 20 to 30 minute walk helps you recover.';
  } else if (missed) {
    label += ' · NOT DONE';
    labelColor = color.muted;
    meta = 'Plans change. You can fit it in today.';
  } else {
    meta = `${exercises.length} exercises · ${sessionMinutes(exercises)} min`;
  }

  // "Plans changed?" fixes
  const fixes: { label: string; on?: boolean; run: () => void }[] = [];
  if (!past) {
    const next = swapWithNext(week, selIdx, today);
    if (next && next.length) fixes.push({ label: `Swap with ${DOW[selIdx + 1]}`, run: () => void swap(selIdx, selIdx + 1) });
    if (isToday && selDay) {
      const shift = restTodayShift(week, today);
      if (shift) fixes.push({ label: 'Rest today, shift the week', run: () => void run(shift, `Rest today. ${selDay.name} and what follows move one day later.`, today) });
      fixes.push({ label: sel.short ? 'Back to full workout' : 'Short on time · 30 min', on: sel.short, run: () => void run(setShort(week, selIdx, !sel.short, today), null) });
    }
  }
  const moveMissed = missed ? moveToToday(week, selIdx, today) : null;

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <StatusBarShield />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 32, gap: 16 }}>
      <Rise style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View style={{ flex: 1, paddingRight: 12 }}>
          <T v="title">Train</T>
          <Pressable accessibilityRole="button" accessibilityLabel={`Program: ${data.programName}. Change or edit it`} hitSlop={{ top: 6, bottom: 10, right: 12 }} onPress={() => router.push('/programs')} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', marginTop: 2, opacity: pressed ? 0.6 : 1 })}>
            <T v="strong" numberOfLines={1} style={{ flexShrink: 1, fontSize: 14, color: color.muted2 }}>{data.programName}</T>
            <Glyph name="next" size={14} stroke={color.muted2} />
          </Pressable>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Workout history" onPress={() => router.push('/history')} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: color.surface1, alignItems: 'center', justifyContent: 'center' }}>
          <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color.text} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
            <Rect x={3} y={4} width={18} height={17} rx={3} />
            <Path d="M8 2v4M16 2v4M3 10h18" />
          </Svg>
        </Pressable>
      </Rise>

      <Rise delay={60}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <T v="strong" style={{ fontSize: 14 }}>This week</T>
          <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: total, now: doneCount }} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: color.pinkTrack, overflow: 'hidden' }}>
            <View style={{ width: `${total ? (doneCount / total) * 100 : 0}%`, height: '100%', backgroundColor: color.pink, borderRadius: 3 }} />
          </View>
          <T v="muted" style={{ fontFamily: font.bold, color: color.muted2 }}>{doneCount} of {total}</T>
        </View>
        <View style={{ marginTop: 10 }}>
          <WeekStrip cells={cells} today={today} selected={selIdx} onSelect={(i) => setPicked(week[i]!.date)} onSwap={(a, b) => void swap(a, b)} />
        </View>
        <T v="muted" style={{ marginTop: 6 }}>Tap a day to see it. Press and hold one, then drag it onto another to swap.</T>
      </Rise>

      <Rise key={sel.date + sel.short} delay={0}>
        <View style={{ borderRadius: 28, backgroundColor: color.surface1, padding: 20 }}>
          <T v="label" style={{ color: labelColor, fontFamily: font.extrabold, letterSpacing: 1 }}>{label}</T>
          <T v="title" style={{ fontSize: 34, lineHeight: 44, marginTop: 6 }}>{name}</T>
          <T v="body" style={{ marginTop: 4, fontSize: 14 }}>{meta}</T>
          {chips.length > 0 ? (
            <View style={{ marginTop: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {chips.map((c) => (
                <View key={c.muscle} style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, backgroundColor: color.surface2 }}>
                  <T v="label" style={{ color: color.text, fontFamily: font.bold }}>{cap(c.muscle)} {c.pct}%</T>
                </View>
              ))}
            </View>
          ) : null}

          <View style={{ marginTop: 16, flexDirection: 'row', gap: 8 }}>
            {done ? <Button kind="secondary" label="See results" onPress={() => router.push({ pathname: '/done', params: { sessionId: done.sessionId } })} style={{ flex: 1 }} /> : null}
            {done ? <Button label="Edit workout" onPress={() => void editDone(done.sessionId)} disabled={busy} style={{ flex: 1 }} /> : null}
            {selDay && !done && !missed ? <Button kind="secondary" label="Preview" onPress={preview} style={{ flex: 2 }} /> : null}
            {selDay && !done && !missed && isToday ? <Button label={resuming ? 'Resume workout' : sel.short ? 'Start short version' : 'Start workout'} onPress={() => void start()} disabled={busy} style={{ flex: 3 }} /> : null}
            {selDay && !done && !missed && !isToday ? <Button label="Do it today" onPress={() => void swap(selIdx, todayIdx)} disabled={busy || todayIdx < 0} style={{ flex: 3 }} /> : null}
            {missed && moveMissed ? <Button label="Do it today" onPress={() => void run(moveMissed, `${selDay!.name} is on today. Today's session moves to the next rest day.`, today)} disabled={busy} style={{ flex: 1 }} /> : null}
          </View>
        </View>
      </Rise>

      {fixes.length > 0 ? (
        <View>
          <T v="strong" style={{ fontSize: 13, color: color.muted }}>Plans changed?</T>
          <View style={{ marginTop: 8, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {fixes.map((f) => (
              <Pressable
                key={f.label}
                accessibilityRole="button"
                accessibilityState={{ selected: !!f.on, disabled: busy }}
                disabled={busy}
                onPress={f.run}
                style={({ pressed }) => ({ height: 44, paddingHorizontal: 14, borderRadius: 22, justifyContent: 'center', borderWidth: 1.5, borderColor: f.on ? color.lime : '#3A3A3C', backgroundColor: f.on ? '#1E2410' : 'transparent', transform: [{ scale: pressed ? 0.96 : 1 }] })}
              >
                <T v="strong" style={{ fontSize: 13, color: f.on ? color.lime : color.text }}>{f.label}</T>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {toast ? <Toast message={toast.message} onUndo={() => void undo()} onHide={hideToast} /> : null}
      </ScrollView>
    </View>
  );
}
