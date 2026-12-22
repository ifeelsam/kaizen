import { localDate, topMuscleShares, weightedSets } from '@fitness/stats';
import { sessionMinutes } from '@fitness/data';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppState } from '../state';
import { color, font } from '../theme';
import { cap, dayLabel, dowName } from '../train/format';
import { Button } from '../ui/Button';
import { ExercisePicture } from '../ui/ExercisePicture';
import { Rise } from '../ui/Rise';
import { T } from '../ui/Text';
import { StatusBarShield } from '../ui/StatusBarShield';
import { loadDayPreview, type PreviewExercise } from '../workout/db';
import { startWorkoutAsking } from '../workout/startFlow';
import { useUnits } from '../units/useUnits';
import { lastLabel } from '../workout/format';
import { Glyph } from '../ui/Glyphs';

export default function Preview() {
  const { dayId, date, short } = useLocalSearchParams<{ dayId: string; date: string; short?: string }>();
  const { app } = useAppState();
  const insets = useSafeAreaInsets();
  const u = useUnits();
  const [day, setDay] = useState<{ name: string; exercises: PreviewExercise[] } | null>(null);
  const [starting, setStarting] = useState(false);
  const isShort = short === '1';
  const isToday = date === localDate(new Date());

  useEffect(() => {
    void loadDayPreview(app.db, dayId, isShort).then(setDay);
  }, [app, dayId, isShort]);

  if (!day) return <View style={{ flex: 1, backgroundColor: color.bg }} />;
  const sets = day.exercises.reduce((n, e) => n + e.sets, 0);
  const shares = topMuscleShares(weightedSets(day.exercises), 3);
  const top = shares[0]?.pct ?? 1;

  const start = async () => {
    setStarting(true);
    try {
      const sessionId = await startWorkoutAsking(app.db, app.store, { dayId, date, short: isShort });
      if (sessionId) router.replace({ pathname: '/workout', params: { sessionId } });
    } finally {
      setStarting(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <StatusBarShield />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 150, gap: 18 }}>
        <Rise>
          <Pressable accessibilityRole="button" accessibilityLabel="Back to Train" onPress={() => router.back()} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: color.surface1, alignItems: 'center', justifyContent: 'center' }}>
            <Glyph name="back" size={22} />
          </Pressable>
        </Rise>
        <Rise delay={60}>
          <T v="label" style={{ color: color.pink, fontFamily: font.bold, letterSpacing: 1 }}>{dayLabel(date, localDate(new Date()))}{isShort ? ' · SHORT' : ''}</T>
          <T v="title" style={{ fontSize: 40, lineHeight: 51, marginTop: 4 }}>{day.name}</T>
          <T v="body" style={{ color: color.muted, marginTop: 4 }}>{day.exercises.length} exercises · {sets} sets · about {sessionMinutes(day.exercises)} min</T>
        </Rise>

        {shares.length > 0 ? (
          <Rise delay={120}>
            <View style={{ borderRadius: 24, backgroundColor: color.surface1, paddingVertical: 16, paddingHorizontal: 18, gap: 10 }}>
              <T v="strong" style={{ fontSize: 14 }}>Where the work goes</T>
              {shares.map((m) => (
                <View key={m.muscle} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <T v="body" style={{ width: 88, color: color.text, fontFamily: font.semibold, fontSize: 13 }}>{cap(m.muscle)}</T>
                  <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: color.pinkTrack, overflow: 'hidden' }}>
                    <View style={{ width: `${(m.pct / top) * 100}%`, height: '100%', borderRadius: 4, backgroundColor: color.pink }} />
                  </View>
                  <T v="body" style={{ width: 40, textAlign: 'right', fontSize: 13 }}>{m.pct}%</T>
                </View>
              ))}
            </View>
          </Rise>
        ) : null}

        <Rise delay={200}>
          <T v="h2" style={{ fontSize: 19, marginBottom: 10 }}>Exercises</T>
          {/* TODO(later): hold to reorder, and "+ Add exercise". */}
          <View style={{ gap: 8 }}>
            {day.exercises.map((e, i) => {
              const s = e.suggestion;
              const topLast = e.last?.[0];
              return (
                <Pressable key={e.exerciseId} accessibilityRole="button" accessibilityLabel={`${e.name}: how to do it`} onPress={() => router.push({ pathname: '/exercise', params: { id: e.exerciseId } })} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10, paddingLeft: 10, paddingRight: 12, borderRadius: 20, backgroundColor: color.surface1, transform: [{ scale: pressed ? 0.99 : 1 }] })}>
                  <View style={{ width: 64, height: 64 }}>
                    <ExercisePicture exerciseId={e.exerciseId} style={{ width: 64, height: 64, borderRadius: 16 }} />
                    <View style={{ position: 'absolute', left: -5, top: -5, width: 24, height: 24, borderRadius: 12, backgroundColor: '#000000', borderWidth: 2, borderColor: color.surface1, alignItems: 'center', justifyContent: 'center' }}>
                      <T v="label" style={{ color: color.text, fontFamily: font.extrabold, fontSize: 11 }}>{i + 1}</T>
                    </View>
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T v="strong">{e.name}</T>
                    <T v="muted" style={{ marginTop: 2 }}>{e.sets} × {e.repMin}–{e.repMax} · {lastLabel(e.last, u.units)}</T>
                    {s.kind === 'up' && topLast ? (
                      <View style={{ marginTop: 8, alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: '#1E2410' }}>
                        <T v="label" style={{ color: color.lime, fontFamily: font.bold }}>↑ Add {u.w(e.stepKg)} {u.label}: you hit {e.repMax} reps at {u.w(topLast.weightKg)} {u.label}</T>
                      </View>
                    ) : null}
                    {s.kind === 'down' && topLast ? (
                      <View style={{ marginTop: 8, alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: color.surface2 }}>
                        <T v="label" style={{ color: color.text, fontFamily: font.bold }}>↓ Go lighter: set 1 was {topLast.reps} reps</T>
                      </View>
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </Rise>
      </ScrollView>

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 14, paddingBottom: insets.bottom + 12, backgroundColor: color.nav, borderTopWidth: 1, borderTopColor: color.surface1 }}>
        {/* TODO(later): a 5 minute warm-up button next to Start. */}
        <Button label={starting ? 'Starting…' : isToday ? 'Start workout' : `Planned for ${dowName(date)}`} onPress={() => void start()} disabled={starting || !isToday} />
      </View>
    </View>
  );
}
