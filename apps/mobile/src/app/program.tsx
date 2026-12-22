import { sessionMinutes } from '@fitness/data';
import { draftProblem, LIMITS, localDate, topMuscleShares, weightedSets, type DraftDay, type DraftExercise, type ProgramDraft } from '@fitness/stats';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, BackHandler, Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { syncWorkoutReminders } from '../notifications/schedule';
import { draftFromTemplate, listPrograms, loadDraft, removeProgram, saveProgram, switchProgram } from '../program/db';
import { ExercisePicker } from '../program/ExercisePicker';
import { useAppState } from '../state';
import { color, font } from '../theme';
import { cap, DOW, shortName } from '../train/format';
import { fmtWeight, toKg, weightLabel } from '../units/convert';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { ExercisePicture } from '../ui/ExercisePicture';
import { Glyph } from '../ui/Glyphs';
import { FormScroll, KeyboardFrame, useScrollIntoViewOnFocus } from '../ui/Keyboard';
import { Rise } from '../ui/Rise';
import { StatusBarShield } from '../ui/StatusBarShield';
import { T } from '../ui/Text';

const LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/** Weight steps in the unit shown: what gyms have plates and dumbbells for. */
const STEPS = { metric: [1, 1.25, 2, 2.5, 5, 10], imperial: [2.5, 5, 10, 20] } as const;

/** "Day A", then B, C: the first letter this program does not use yet. */
const nextName = (days: DraftDay[]) => `Day ${[...'ABCDEFG'].find((l) => !days.some((d) => d.name === `Day ${l}`)) ?? 'A'}`;

/** Change a program, or a copy of a ready-made one (building from nothing is done on the web dashboard): its name, which weekdays it trains, and the exercises of each day. Nothing is saved until Save. */
export default function ProgramEditor() {
  const { id, template } = useLocalSearchParams<{ id?: string; template?: string }>();
  const { app } = useAppState();
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState<ProgramDraft | null>(null);
  const [isCurrent, setIsCurrent] = useState(false);
  const [selected, setSelected] = useState<number | null>(null); // a weekday
  const [open, setOpen] = useState<string | null>(null); // the exercise whose numbers are showing
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saved = useRef('');

  useEffect(() => {
    void (async () => {
      try {
        const d = id ? await loadDraft(app.db, id) : await draftFromTemplate(app.db, template ?? '');
        if (id) setIsCurrent((await listPrograms(app.db)).some((p) => p.id === id && p.current));
        saved.current = JSON.stringify(d);
        setDraft(d);
        setSelected(d.days[0]?.weekday ?? null);
      } catch (e) {
        Alert.alert('Could not open it', e instanceof Error ? e.message : undefined, [{ text: 'OK', onPress: () => router.back() }]);
      }
    })();
  }, [app, id, template]);

  const leave = useCallback(() => {
    if (!draft || JSON.stringify(draft) === saved.current) return router.back();
    Alert.alert('Leave without saving?', 'Your changes to this program will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: () => router.back() },
    ]);
  }, [draft]);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      leave();
      return true;
    });
    return () => sub.remove();
  }, [leave]);

  if (!draft) return <View style={{ flex: 1, backgroundColor: color.bg }} />;
  const day = draft.days.find((d) => d.weekday === selected) ?? null;
  const change = (next: Partial<ProgramDraft>) => {
    setError(null);
    setDraft({ ...draft, ...next });
  };
  const patchDay = (patch: Partial<DraftDay>) => change({ days: draft.days.map((d) => (d === day ? { ...d, ...patch } : d)).sort((a, b) => a.weekday - b.weekday) });
  const patchExercise = (exerciseId: string, patch: Partial<DraftExercise>) => day && patchDay({ exercises: day.exercises.map((e) => (e.exerciseId === exerciseId ? { ...e, ...patch } : e)) });
  const move = (i: number, by: 1 | -1) => {
    if (!day) return;
    const list = [...day.exercises];
    const [e] = list.splice(i, 1);
    list.splice(i + by, 0, e!);
    patchDay({ exercises: list });
  };

  const pickDay = (w: number) => {
    setOpen(null);
    setSelected(w);
    if (!draft.days.some((d) => d.weekday === w)) change({ days: [...draft.days, { name: nextName(draft.days), weekday: w, exercises: [] }].sort((a, b) => a.weekday - b.weekday) });
  };
  const removeDay = () => {
    if (!day) return;
    const go = () => {
      const days = draft.days.filter((d) => d !== day);
      change({ days });
      setSelected(days[0]?.weekday ?? null);
    };
    if (day.exercises.length === 0) return go();
    Alert.alert(`Make ${LONG[day.weekday]} a rest day?`, `${day.name.trim() || 'This day'} and its exercises leave the program.`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: go }]);
  };

  const save = async (use: boolean) => {
    const problem = draftProblem(draft);
    if (problem) {
      setError(problem);
      const empty = problem.startsWith('Add an exercise') ? draft.days.find((d) => d.exercises.length === 0) : undefined;
      if (empty) setSelected(empty.weekday); // bring the day that needs work into view
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const today = localDate(new Date());
      const programId = await saveProgram(app.db, app.store, draft, today);
      if (use) await switchProgram(app.db, app.store, programId, today);
      if (use || isCurrent) void syncWorkoutReminders(app.db).catch(() => undefined);
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
      setBusy(false);
    }
  };
  const remove = () =>
    Alert.alert(`Remove ${draft.name}?`, 'Workouts you did on it stay in your history.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => void removeProgram(app.db, app.store, id!).then(() => router.back(), (e: unknown) => setError(e instanceof Error ? e.message : 'Could not remove it.')) },
    ]);

  const chips = day ? topMuscleShares(weightedSets(day.exercises), 3) : [];
  const free = LONG.map((_, w) => w).filter((w) => !draft.days.some((d) => d.weekday === w));

  return (
    <KeyboardFrame>
      <StatusBarShield />
      <FormScroll contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 32, gap: 22 }}>
        <Rise style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={leave} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: color.surface1, alignItems: 'center', justifyContent: 'center' }}>
            <Glyph name="back" size={22} />
          </Pressable>
          <T v="title">{id ? 'Edit program' : 'New program'}</T>
        </Rise>

        <Rise delay={60} style={{ gap: 6 }}>
          <T v="label">Name</T>
          <Field label="Program name" value={draft.name} onChange={(name) => change({ name })} placeholder="My program" style={{ height: 54, borderRadius: 18, backgroundColor: color.surface1, paddingHorizontal: 18, fontFamily: font.bold, fontSize: 18 }} />
        </Rise>

        <Rise delay={120}>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {LONG.map((name, w) => {
              const d = draft.days.find((x) => x.weekday === w);
              const on = d !== undefined && d === day;
              return (
                <Pressable
                  key={name}
                  accessibilityRole="button"
                  accessibilityLabel={d ? `${name}: ${d.name}, ${d.exercises.length} exercises` : `${name}: rest. Add a workout`}
                  accessibilityState={{ selected: on }}
                  onPress={() => pickDay(w)}
                  style={({ pressed }) => ({ flex: 1, height: 76, borderRadius: 18, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: d ? color.surface1 : 'transparent', borderWidth: on ? 2 : 1.5, borderStyle: d ? 'solid' : 'dashed', borderColor: on ? color.text : d ? color.surface1 : '#3A3A3C', transform: [{ scale: pressed ? 0.95 : 1 }] })}
                >
                  <T v="label" style={{ color: d ? color.text : color.muted, fontFamily: font.bold }}>{DOW[w]![0]}</T>
                  {d ? <T v="label" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ fontSize: 11, paddingHorizontal: 2, color: d.exercises.length === 0 ? color.muted : color.pink, fontFamily: font.bold }}>{d.name.trim() ? shortName(d.name) : '–'}</T> : <Glyph name="plus" size={14} stroke={color.muted} />}
                </Pressable>
              );
            })}
          </View>
          <T v="muted" style={{ marginTop: 8 }}>{draft.days.length === 0 ? 'Tap the days you want to train.' : 'Tap an empty day to train on it too.'}</T>
        </Rise>

        {day ? (
          <Rise key={day.weekday} style={{ gap: 10 }}>
            <View style={{ borderRadius: 28, backgroundColor: color.surface1, padding: 20, gap: 12 }}>
              <View>
                <T v="label" style={{ color: color.pink, fontFamily: font.extrabold, letterSpacing: 1 }}>{LONG[day.weekday]!.toUpperCase()}</T>
                <Field label={`Name of ${LONG[day.weekday]}`} value={day.name} onChange={(name) => patchDay({ name })} placeholder="Name this day" style={{ height: 44, padding: 0, fontFamily: font.extrabold, fontSize: 26 }} />
                <T v="muted">{day.exercises.length === 0 ? 'No exercises yet' : `${day.exercises.length} exercise${day.exercises.length === 1 ? '' : 's'} · about ${sessionMinutes(day.exercises)} min`}</T>
              </View>
              {chips.length > 0 ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {chips.map((c) => (
                    <View key={c.muscle} style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, backgroundColor: color.surface2 }}>
                      <T v="label" style={{ color: color.text, fontFamily: font.bold }}>{cap(c.muscle)} {c.pct}%</T>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>

            {day.exercises.map((e, i) => (
              <ExerciseRow
                key={e.exerciseId}
                e={e}
                open={open === e.exerciseId}
                onToggle={() => setOpen(open === e.exerciseId ? null : e.exerciseId)}
                onChange={(patch) => patchExercise(e.exerciseId, patch)}
                onUp={i > 0 ? () => move(i, -1) : undefined}
                onDown={i < day.exercises.length - 1 ? () => move(i, 1) : undefined}
                onRemove={() => patchDay({ exercises: day.exercises.filter((x) => x !== e) })}
              />
            ))}

            <Button kind="secondary" label="Add exercises" disabled={day.exercises.length >= LIMITS.exercises} onPress={() => setPicking(true)} />

            <View style={{ marginTop: 14, gap: 10 }}>
              {free.length > 0 ? (
                <>
                  <T v="strong" style={{ fontSize: 13, color: color.muted }}>Move {day.name.trim() || 'this day'} to</T>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {free.map((w) => <Chip key={w} label={DOW[w]!} onPress={() => { patchDay({ weekday: w }); setSelected(w); }} />)}
                  </View>
                </>
              ) : null}
              <TextButton label={`Make ${LONG[day.weekday]} a rest day`} onPress={removeDay} />
            </View>
          </Rise>
        ) : null}

        {id && !isCurrent ? <TextButton danger label="Remove this program" onPress={remove} /> : null}
      </FormScroll>

      <View style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 12, backgroundColor: color.nav, borderTopWidth: 1, borderTopColor: color.surface1, gap: 10 }}>
        {error ? <T v="muted" accessibilityLiveRegion="polite" style={{ color: color.danger }}>{error}</T> : null}
        {isCurrent ? (
          <Button label={busy ? 'Saving…' : 'Save'} disabled={busy} onPress={() => void save(false)} />
        ) : (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button kind="secondary" label="Save" disabled={busy} onPress={() => void save(false)} style={{ flex: 2 }} />
            <Button label="Save and use" disabled={busy} onPress={() => void save(true)} style={{ flex: 3 }} />
          </View>
        )}
      </View>

      {picking && day ? (
        <ExercisePicker
          dayName={`${day.name.trim() || 'this day'}, ${LONG[day.weekday]}`}
          already={day.exercises.map((e) => e.exerciseId)}
          room={LIMITS.exercises - day.exercises.length}
          onClose={() => setPicking(false)}
          onAdd={(picked) => {
            patchDay({ exercises: [...day.exercises, ...picked.map((p) => ({ exerciseId: p.id, name: p.name, primary: p.primary, secondary: p.secondary, sets: 3, repMin: 8, repMax: 12, stepKg: 2.5 }))] });
            setPicking(false);
          }}
        />
      ) : null}
    </KeyboardFrame>
  );
}

function Field({ label, value, onChange, placeholder, style }: { label: string; value: string; onChange: (t: string) => void; placeholder: string; style: object }) {
  const focus = useScrollIntoViewOnFocus();
  return <TextInput ref={focus.ref} onFocus={focus.onFocus} accessibilityLabel={label} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor="#636366" maxLength={LIMITS.name} returnKeyType="done" style={[{ color: color.text }, style]} />;
}

function TextButton({ label, onPress, danger }: { label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ height: 44, alignSelf: 'flex-start', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
      <T v="strong" style={{ fontSize: 14, color: danger ? color.danger : color.muted2 }}>{label}</T>
    </Pressable>
  );
}

/** One exercise. Closed it reads "3 × 8–12"; tapped, it opens to change the numbers, its place, or take it out. */
function ExerciseRow({ e, open, onToggle, onChange, onUp, onDown, onRemove }: { e: DraftExercise; open: boolean; onToggle: () => void; onChange: (patch: Partial<DraftExercise>) => void; onUp?: () => void; onDown?: () => void; onRemove: () => void }) {
  const { units } = useAppState();
  const reps = e.repMin === e.repMax ? `${e.repMin}` : `${e.repMin}–${e.repMax}`;
  const steps = STEPS[units];
  const shown = Number(fmtWeight(e.stepKg, units));
  const smaller = [...steps].reverse().find((s) => s < shown - 0.01);
  const bigger = steps.find((s) => s > shown + 0.01);
  return (
    <View style={{ borderRadius: 20, backgroundColor: color.surface1, overflow: 'hidden' }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${e.name}, ${e.sets} sets of ${reps}`} onPress={onToggle} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 10, paddingRight: 16 }}>
        <ExercisePicture exerciseId={e.exerciseId} style={{ width: 60, height: 60, borderRadius: 16 }} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v="strong" style={{ fontSize: 15 }} numberOfLines={2}>{e.name}</T>
          <T v="muted" style={{ marginTop: 2 }}>{e.sets} × {reps}</T>
        </View>
        <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}><Glyph name="down" size={18} stroke={color.muted} /></View>
      </Pressable>
      {open ? (
        <View style={{ paddingHorizontal: 16, paddingBottom: 14, gap: 10 }}>
          <StepRow label="Sets" value={`${e.sets}`} onLess={e.sets > 1 ? () => onChange({ sets: e.sets - 1 }) : undefined} onMore={e.sets < LIMITS.sets ? () => onChange({ sets: e.sets + 1 }) : undefined} />
          <StepRow label="Fewest reps" value={`${e.repMin}`} onLess={e.repMin > 1 ? () => onChange({ repMin: e.repMin - 1 }) : undefined} onMore={e.repMin < LIMITS.reps ? () => onChange({ repMin: e.repMin + 1, repMax: Math.max(e.repMax, e.repMin + 1) }) : undefined} />
          <StepRow label="Most reps" value={`${e.repMax}`} onLess={e.repMax > 1 ? () => onChange({ repMax: e.repMax - 1, repMin: Math.min(e.repMin, e.repMax - 1) }) : undefined} onMore={e.repMax < LIMITS.reps ? () => onChange({ repMax: e.repMax + 1 }) : undefined} />
          <StepRow label="Add when you hit them all" value={`${shown} ${weightLabel(units)}`} onLess={smaller !== undefined ? () => onChange({ stepKg: toKg(smaller, units) }) : undefined} onMore={bigger !== undefined ? () => onChange({ stepKg: toKg(bigger, units) }) : undefined} />
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
            <Small label="Move up" onPress={onUp} />
            <Small label="Move down" onPress={onDown} />
            <Small label="Remove" danger onPress={onRemove} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

function StepRow({ label, value, onLess, onMore }: { label: string; value: string; onLess?: () => void; onMore?: () => void }) {
  const btn = (name: 'minus' | 'plus', act: (() => void) | undefined): ReactNode => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${name === 'minus' ? 'less' : 'more'}`} accessibilityState={{ disabled: !act }} disabled={!act} onPress={act} style={({ pressed }) => ({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: act ? 1 : 0.3, transform: [{ scale: pressed ? 0.9 : 1 }] })}>
      <Glyph name={name} size={18} />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <T v="body" style={{ flex: 1, fontSize: 14 }}>{label}</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: 22, backgroundColor: color.surface2 }}>
        {btn('minus', onLess)}
        <T v="strong" style={{ minWidth: 60, textAlign: 'center', fontFamily: font.extrabold, fontVariant: ['tabular-nums'] }}>{value}</T>
        {btn('plus', onMore)}
      </View>
    </View>
  );
}

function Small({ label, onPress, danger }: { label: string; onPress?: () => void; danger?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !onPress }} disabled={!onPress} onPress={onPress} style={({ pressed }) => ({ flex: 1, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: color.surface2, opacity: onPress ? 1 : 0.35, transform: [{ scale: pressed ? 0.96 : 1 }] })}>
      <T v="strong" style={{ fontSize: 13, color: danger ? color.danger : color.text }}>{label}</T>
    </Pressable>
  );
}
