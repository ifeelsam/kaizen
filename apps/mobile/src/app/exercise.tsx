import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { loadExerciseGuide, type ExerciseGuide } from '../exercise/db';
import { pictureCount } from '../exercise/photos';
import { useAppState } from '../state';
import { color, font } from '../theme';
import { cap } from '../train/format';
import { ExercisePicture } from '../ui/ExercisePicture';
import { Rise } from '../ui/Rise';
import { StatusBarShield } from '../ui/StatusBarShield';
import { T } from '../ui/Text';
import { useUnits } from '../units/useUnits';
import { Glyph } from '../ui/Glyphs';

const shortDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const monthDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** How to do an exercise, and how you have done it. Reached from the workout preview and the live workout. */
export default function Exercise() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { app } = useAppState();
  const insets = useSafeAreaInsets();
  const u = useUnits();
  const [guide, setGuide] = useState<ExerciseGuide | null | undefined>(undefined);
  const [tab, setTab] = useState<'how' | 'history'>('how');
  const [pic, setPic] = useState(0);

  useEffect(() => {
    void loadExerciseGuide(app.db, id).then(setGuide);
  }, [app, id]);

  if (guide === undefined) return <View style={{ flex: 1, backgroundColor: color.bg }} />;
  const h = guide?.history;
  const recent = h ? h.sessions.slice(0, 6).reverse() : []; // oldest to newest, for the chart
  const top = Math.max(1, ...recent.map((s) => s.topWeightKg));
  const photoCount = guide ? pictureCount(guide.id, guide.images) : 0;

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <StatusBarShield />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: insets.bottom + 40, gap: 16 }}>
        <Rise style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: color.surface1, alignItems: 'center', justifyContent: 'center' }}>
            <Glyph name="back" size={22} />
          </Pressable>
          <T v="title" style={{ flex: 1, fontSize: 24, lineHeight: 31 }} numberOfLines={2}>{guide?.name ?? 'Exercise'}</T>
        </Rise>

        {!guide ? (
          <T v="body">This exercise is not in the library any more.</T>
        ) : (
          <>
            <Rise delay={60}>
              <Pressable accessibilityRole="button" accessibilityLabel={photoCount > 1 ? 'Show the next photo' : 'Exercise photo'} onPress={() => photoCount > 1 && setPic((p) => (p + 1) % photoCount)}>
                <ExercisePicture exerciseId={guide.id} index={pic} iconSize={40} style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 24, backgroundColor: color.surface1 }} />
                {photoCount > 1 ? (
                  <View style={{ position: 'absolute', right: 12, bottom: 12, flexDirection: 'row', gap: 6 }}>
                    {Array.from({ length: photoCount }, (_, i) => (
                      <View key={i} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: i === pic ? color.text : 'rgba(255,255,255,0.35)' }} />
                    ))}
                  </View>
                ) : null}
              </Pressable>
            </Rise>

            <Rise delay={120}>
              <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 4, padding: 4, borderRadius: 24, backgroundColor: color.surface1 }}>
                {([['how', 'How to'], ['history', 'Your history']] as const).map(([key, label]) => (
                  <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: tab === key }} onPress={() => setTab(key)} style={{ flex: 1, height: 44, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: tab === key ? '#3A3A3C' : 'transparent' }}>
                    <T v="strong" style={{ fontSize: 14, fontFamily: font.bold, color: tab === key ? color.text : color.muted }}>{label}</T>
                  </Pressable>
                ))}
              </View>
            </Rise>

            {tab === 'how' ? (
              <View style={{ gap: 16 }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {guide.primary.map((m) => (
                    <View key={m} style={{ paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, backgroundColor: color.pink }}>
                      <T v="label" style={{ color: '#000000', fontFamily: font.extrabold, fontSize: 13 }}>{cap(m)} · main</T>
                    </View>
                  ))}
                  {guide.secondary.map((m) => (
                    <View key={m} style={{ paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, backgroundColor: color.surface2 }}>
                      <T v="label" style={{ color: color.text, fontFamily: font.bold, fontSize: 13 }}>{cap(m)} · helps</T>
                    </View>
                  ))}
                </View>
                {guide.instructions.length === 0 ? <T v="body">No written steps for this one.</T> : null}
                <View style={{ gap: 14 }}>
                  {guide.instructions.map((step, i) => (
                    <View key={i} style={{ flexDirection: 'row', gap: 12 }}>
                      <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: color.surface2, alignItems: 'center', justifyContent: 'center' }}>
                        <T v="label" style={{ color: color.text, fontFamily: font.extrabold, fontSize: 13 }}>{i + 1}</T>
                      </View>
                      <T v="body" style={{ flex: 1, fontSize: 15, lineHeight: 22, color: color.text }}>{step}</T>
                    </View>
                  ))}
                </View>
              </View>
            ) : !h || h.sessions.length === 0 ? (
              <T v="body">Your history shows up here after your first workout with this exercise.</T>
            ) : (
              <View style={{ gap: 12 }}>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1, borderRadius: 20, backgroundColor: color.surface1, paddingVertical: 14, paddingHorizontal: 16 }}>
                    <T v="muted" style={{ fontSize: 13 }}>Best set</T>
                    <T v="title" style={{ fontSize: 24, lineHeight: 31 }}>{h.best ? `${u.w(h.best.weightKg)} × ${h.best.reps}` : '–'}</T>
                    <T v="muted" style={{ fontSize: 12 }}>{h.best ? shortDate(h.best.date) : ''}</T>
                  </View>
                  <View style={{ flex: 1, borderRadius: 20, backgroundColor: color.surface1, paddingVertical: 14, paddingHorizontal: 16 }}>
                    <T v="muted" style={{ fontSize: 13 }}>{h.change ? `Since ${monthDay(h.change.sinceDate)}` : 'So far'}</T>
                    <T v="title" style={{ fontSize: 24, lineHeight: 31, color: h.change && h.change.kg > 0 ? color.lime : color.text }}>
                      {h.change ? `${h.change.kg > 0 ? '+' : ''}${u.w(h.change.kg)} ${u.label}` : '1 session'}
                    </T>
                    <T v="muted" style={{ fontSize: 12 }}>{h.change ? 'on your top set' : 'a second one shows the change'}</T>
                  </View>
                </View>

                {recent.length > 1 ? (
                  <View style={{ borderRadius: 20, backgroundColor: color.surface1, padding: 16 }}>
                    <T v="muted" style={{ fontSize: 13 }}>Top set, last {recent.length} sessions</T>
                    <View accessibilityLabel={`Top set per session: ${recent.map((s) => u.w(s.topWeightKg)).join(', ')}`} style={{ marginTop: 12, height: 84, flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
                      {recent.map((s, i) => (
                        <View key={s.sessionId} style={{ flex: 1, height: `${Math.max(12, (s.topWeightKg / top) * 100)}%`, borderRadius: 8, backgroundColor: i === recent.length - 1 ? color.pink : color.pinkTrack }} />
                      ))}
                    </View>
                    <View style={{ marginTop: 6, flexDirection: 'row', justifyContent: 'space-between' }}>
                      <T v="label" style={{ fontSize: 11 }}>{u.w(recent[0]!.topWeightKg)} {u.label}</T>
                      <T v="label" style={{ fontSize: 11 }}>{u.w(recent[recent.length - 1]!.topWeightKg)} {u.label}</T>
                    </View>
                  </View>
                ) : null}

                <View style={{ borderRadius: 20, backgroundColor: color.surface1, paddingHorizontal: 16 }}>
                  {h.sessions.slice(0, 12).map((s, i, all) => (
                    <View key={s.sessionId} style={{ minHeight: 46, paddingVertical: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, borderBottomWidth: i === all.length - 1 ? 0 : 1, borderBottomColor: color.surface2 }}>
                      <T v="muted" style={{ fontSize: 14 }}>{shortDate(s.date)}</T>
                      <T v="strong" style={{ fontSize: 14, flexShrink: 1, textAlign: 'right' }}>{groupSets(s.sets, u)}</T>
                    </View>
                  ))}
                </View>
              </View>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

/** "35 kg × 13, 12, 11": sets at the same weight share the weight. */
function groupSets(sets: { weightKg: number; reps: number }[], u: ReturnType<typeof useUnits>): string {
  const groups: { kg: number; reps: number[] }[] = [];
  for (const s of sets) {
    const last = groups[groups.length - 1];
    if (last && last.kg === s.weightKg) last.reps.push(s.reps);
    else groups.push({ kg: s.weightKg, reps: [s.reps] });
  }
  return groups.map((g) => `${u.w(g.kg)} ${u.label} × ${g.reps.join(', ')}`).join(' · ');
}
