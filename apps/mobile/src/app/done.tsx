import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppState } from '../state';
import { color, font } from '../theme';
import { Button } from '../ui/Button';
import { Rise } from '../ui/Rise';
import { T } from '../ui/Text';
import { StatusBarShield } from '../ui/StatusBarShield';
import { clock, skipped, totals, volumeChange } from '../workout/cursor';
import type { NewRecord } from '@fitness/stats';
import { loadSession, loadSessionRecords, previousVolume, reopenWorkout, type SessionData } from '../workout/db';
import { useUnits } from '../units/useUnits';

export default function Done() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const { app } = useAppState();
  const insets = useSafeAreaInsets();
  const u = useUnits();
  const [session, setSession] = useState<SessionData | null>(null);
  const [prev, setPrev] = useState<number | null>(null);
  const [records, setRecords] = useState<NewRecord[]>([]);
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    void loadSession(app.db, sessionId).then(async (s) => {
      setSession(s);
      setPrev(await previousVolume(app.db, s.programDayId, s.startedAt));
      setRecords(await loadSessionRecords(app.db, s.id));
    });
  }, [app, sessionId]);

  if (!session) return <View style={{ flex: 1, backgroundColor: color.bg }} />;
  // Reopen the workout to correct sets or log ones that were skipped, then finish it again.
  const edit = async () => {
    try {
      await reopenWorkout(app.db, app.store, session.id);
      router.replace({ pathname: '/workout', params: { sessionId: session.id } });
    } catch (e) {
      setEditError(e instanceof Error ? e.message : 'Could not reopen');
    }
  };
  const t = totals(session.exercises);
  const left = skipped(session.exercises);
  const change = volumeChange(prev, t.volumeKg);
  const when = new Date(session.endedAt ?? session.startedAt);
  const stat = (label: string, value: string, sub?: string) => (
    <View style={{ flex: 1, borderRadius: 20, backgroundColor: color.surface1, paddingVertical: 12, paddingHorizontal: 14 }}>
      <T v="muted">{label}</T>
      <T v="title" style={{ fontSize: 22, lineHeight: 28 }}>{value}{sub ? <T v="muted" style={{ fontSize: 14 }}> {sub}</T> : null}</T>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <StatusBarShield />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 16, paddingHorizontal: 20, paddingBottom: 130, gap: 16 }}>
        <T v="muted" style={{ fontFamily: font.semibold }}>{when.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} · {when.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</T>

        <Rise style={{ alignItems: 'center' }}>
          <Svg width={128} height={128} viewBox="0 0 128 128">
            <Circle cx={64} cy={64} r={52} stroke={color.pinkTrack} strokeWidth={14} fill="none" />
            <Circle cx={64} cy={64} r={52} stroke={color.pink} strokeWidth={14} strokeLinecap="round" fill="none" strokeDasharray="290.2 326.7" transform="rotate(-90 64 64)" />
            <Path d="M44 66l14 14 26-30" stroke={color.pink} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </Svg>
          <T v="title" style={{ marginTop: 12, fontSize: 34 }}>{session.name} done</T>
          {change !== null ? (
            <View style={{ marginTop: 8, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: change >= 0 ? '#1E2410' : color.surface2 }}>
              <T v="strong" style={{ fontSize: 14, color: change >= 0 ? color.lime : color.text }}>
                {change >= 0 ? `↑ ${change}% more volume than last ${session.name}` : `${Math.abs(change)}% less volume than last ${session.name}`}
              </T>
            </View>
          ) : null}
        </Rise>

        <Rise delay={120}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {stat('Time', clock((session.endedAt ?? session.startedAt) - session.startedAt))}
            {stat('Sets', String(t.done), `/ ${t.total}`)}
            {stat(`Volume, ${u.label}`, u.vol(t.volumeKg))}
          </View>
        </Rise>

        {records.length > 0 ? (
          <Rise delay={160}>
            <View style={{ borderRadius: 24, backgroundColor: color.surface1, paddingTop: 16, paddingHorizontal: 18, paddingBottom: 6 }}>
              <T v="h2" style={{ fontSize: 17 }}>{records.length} new {records.length === 1 ? 'record' : 'records'}</T>
              {records.map((r, i) => (
                <View key={r.exerciseId} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, height: 60, borderBottomWidth: i === records.length - 1 ? 0 : 1, borderBottomColor: color.surface2 }}>
                  <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: '#1E2410', alignItems: 'center', justifyContent: 'center' }}>
                    <T v="strong" style={{ color: color.lime, fontSize: 16 }}>★</T>
                  </View>
                  <View style={{ flex: 1 }}>
                    <T v="strong" style={{ fontSize: 15 }} numberOfLines={1}>{session.exercises.find((e) => e.exerciseId === r.exerciseId)?.name ?? r.exerciseId}</T>
                    <T v="muted">{describe(r, u)}</T>
                  </View>
                  <T v="strong" style={{ fontSize: 14, fontFamily: font.extrabold, color: color.lime }}>{gain(r, u)}</T>
                </View>
              ))}
            </View>
          </Rise>
        ) : null}
        {/* TODO(later): "Sets this week" per muscle against a target, and "Add to <next day>" for skipped exercises (needs one-off extra exercises). */}

        {left.length > 0 ? (
          <Rise delay={200}>
            <View style={{ borderRadius: 24, backgroundColor: color.surface1, paddingVertical: 16, paddingHorizontal: 18, gap: 10 }}>
              <T v="h2" style={{ fontSize: 17 }}>Not done today</T>
              {left.map((e) => (
                <View key={e.name} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                  <T v="body" style={{ flex: 1, color: color.text, fontFamily: font.semibold }}>{e.name}</T>
                  <T v="muted">{e.left} of {e.of} sets left</T>
                </View>
              ))}
              <T v="muted">That is fine. The next session carries on from where you are.</T>
            </View>
          </Rise>
        ) : null}
      </ScrollView>

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 14, paddingBottom: insets.bottom + 12, backgroundColor: color.nav, borderTopWidth: 1, borderTopColor: color.surface1 }}>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button kind="secondary" label={editError ?? 'Edit workout'} onPress={() => void edit()} style={{ flex: 1 }} />
          <Button label="Back to Train" onPress={() => router.replace('/(tabs)/train')} style={{ flex: 1.4 }} />
        </View>
      </View>
    </View>
  );
}

type U = ReturnType<typeof useUnits>;

const describe = (r: NewRecord, u: U) =>
  r.kind === 'heaviest' ? `Heaviest set · ${u.w(r.weightKg)} ${u.label} × ${r.reps}` : r.kind === 'reps' ? `Most reps at ${u.w(r.weightKg)} ${u.label} · ${r.reps}` : `Estimated 1-rep max · ${u.w(r.weightKg)} ${u.label} × ${r.reps}`;

const gain = (r: NewRecord, u: U) => (r.kind === 'reps' ? `+${r.change} ${r.change === 1 ? 'rep' : 'reps'}` : `+${u.w(Number(r.change.toFixed(1)))} ${u.label}`);
