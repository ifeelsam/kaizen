import { programTypes, templates } from '@fitness/data';
import { localDate } from '@fitness/stats';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { syncWorkoutReminders } from '../notifications/schedule';
import { listPrograms, switchProgram, type ProgramSummary } from '../program/db';
import { WeekDots } from '../program/WeekDots';
import { useAppState } from '../state';
import { useSyncStatus } from '../sync/useSync';
import { color, font } from '../theme';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Glyph } from '../ui/Glyphs';
import { Rise } from '../ui/Rise';
import { StatusBarShield } from '../ui/StatusBarShield';
import { T } from '../ui/Text';

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const facts = (p: ProgramSummary) => [plural(p.days.length, 'day'), plural(p.exercises, 'exercise'), p.workouts > 0 ? `${plural(p.workouts, 'workout')} done` : null].filter(Boolean).join(' · ');
const dayNames = (days: { name: string }[]) => days.map((d) => d.name).join(' · ');

/** Your programs: the one in use, the others you saved, and ways to start a new one. */
export default function Programs() {
  const { app } = useAppState();
  const insets = useSafeAreaInsets();
  const { dataVersion } = useSyncStatus();
  const [programs, setPrograms] = useState<ProgramSummary[] | null>(null);
  const [perWeek, setPerWeek] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => setPrograms(await listPrograms(app.db)), [app]);
  useFocusEffect(useCallback(() => void load(), [load]));
  useEffect(() => void load(), [load, dataVersion]); // a program made on another phone shows up when it syncs

  if (!programs) return <View style={{ flex: 1, backgroundColor: color.bg }} />;
  const current = programs.find((p) => p.current);
  const others = programs.filter((p) => !p.current);
  const n = perWeek ?? Math.min(6, Math.max(2, current?.days.length ?? 3));
  const ready = templates.filter((t) => t.daysPerWeek === n);

  const use = async (id: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await switchProgram(app.db, app.store, id, localDate(new Date()));
      void syncWorkoutReminders(app.db).catch(() => undefined);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not switch.');
    } finally {
      setBusy(false);
    }
  };
  const edit = (id: string) => router.push({ pathname: '/program', params: { id } });

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <StatusBarShield />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: insets.bottom + 32, gap: 28 }}>
        <Rise style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: color.surface1, alignItems: 'center', justifyContent: 'center' }}>
            <Glyph name="back" size={22} />
          </Pressable>
          <T v="title">Programs</T>
        </Rise>

        {current ? (
          <Rise key={current.id} delay={60}>
            <View style={{ borderRadius: 28, backgroundColor: color.surface1, padding: 20, gap: 16 }}>
              <View>
                <T v="label" style={{ color: color.pink, fontFamily: font.extrabold, letterSpacing: 1 }}>YOU'RE ON</T>
                <T v="title" style={{ fontSize: 32, lineHeight: 41, marginTop: 4 }}>{current.name}</T>
                <T v="body" style={{ fontSize: 14 }}>{dayNames(current.days)}</T>
              </View>
              <WeekDots strong weekdays={current.days.map((d) => d.weekday)} />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <T v="muted" style={{ flex: 1 }}>{facts(current)}</T>
                <Button kind="secondary" label="Edit" onPress={() => edit(current.id)} style={{ height: 44 }} />
              </View>
            </View>
          </Rise>
        ) : null}

        {others.length > 0 ? (
          <Rise delay={120} style={{ gap: 10 }}>
            <T v="h2" style={{ fontSize: 19 }}>Your other programs</T>
            {others.map((p) => (
              <View key={p.id} style={{ borderRadius: 24, backgroundColor: color.surface1, padding: 18, gap: 14 }}>
                <View>
                  <T v="strong" style={{ fontSize: 17 }}>{p.name}</T>
                  <T v="muted" style={{ marginTop: 2 }}>{facts(p)}</T>
                </View>
                <WeekDots weekdays={p.days.map((d) => d.weekday)} />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button kind="secondary" label="Edit" onPress={() => edit(p.id)} style={{ flex: 1, height: 44 }} />
                  <Button label="Use this" disabled={busy} onPress={() => void use(p.id)} style={{ flex: 1, height: 44 }} />
                </View>
              </View>
            ))}
            {error ? <T v="muted" style={{ color: color.danger }}>{error}</T> : null}
          </Rise>
        ) : null}

        <Rise delay={180} style={{ gap: 10 }}>
          <T v="h2" style={{ fontSize: 19 }}>Start a new one</T>
          <Pressable accessibilityRole="button" onPress={() => router.push('/program')} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18, borderRadius: 24, backgroundColor: color.pinkTrack, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: color.pink, alignItems: 'center', justifyContent: 'center' }}>
              <Glyph name="plus" size={22} stroke="#000000" width={3} />
            </View>
            <View style={{ flex: 1 }}>
              <T v="strong" style={{ fontSize: 17 }}>Build your own</T>
              <T v="muted" style={{ color: color.muted2 }}>Pick your days, then fill them with exercises.</T>
            </View>
          </Pressable>

          <T v="body" style={{ marginTop: 10, fontSize: 14 }}>Or take a ready-made one and change what you like. Days a week:</T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[2, 3, 4, 5, 6].map((x) => <Chip key={x} label={`${x}`} selected={x === n} onPress={() => setPerWeek(x)} />)}
          </View>
          <View style={{ marginTop: 4, gap: 8 }}>
            {ready.map((t) => (
              <Pressable key={t.id} accessibilityRole="button" accessibilityLabel={`Start from ${t.name}`} onPress={() => router.push({ pathname: '/program', params: { template: t.id } })} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 18, borderRadius: 24, backgroundColor: color.surface1, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
                <View style={{ flex: 1, gap: 3 }}>
                  <T v="strong">{t.name}</T>
                  <T v="muted" style={{ color: color.muted2 }}>{dayNames(t.days)}</T>
                  <T v="muted">{programTypes.find((p) => p.id === t.type)?.blurb}</T>
                </View>
                <Glyph name="next" size={18} stroke={color.muted} />
              </Pressable>
            ))}
          </View>
        </Rise>
      </ScrollView>
    </View>
  );
}
