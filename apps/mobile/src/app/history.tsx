import { addDays, addMonths, localDate, monthCells, monthStartOf, resolveWeek, weekStartOf, type Slot } from '@fitness/stats';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useSyncStatus } from '../sync/useSync';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppState } from '../state';
import { useUnits } from '../units/useUnits';
import { color, font } from '../theme';
import { loadHistoryMonth, type HistoryMonth } from '../today/queries';
import { DOW, dowName } from '../train/format';
import { Button } from '../ui/Button';
import { Rise } from '../ui/Rise';
import { T } from '../ui/Text';
import { StatusBarShield } from '../ui/StatusBarShield';

export default function History() {
  const { app } = useAppState();
  const insets = useSafeAreaInsets();
  const u = useUnits();
  const today = localDate(new Date());
  const [month, setMonth] = useState(monthStartOf(today));
  const [sel, setSel] = useState(today);
  const [h, setH] = useState<HistoryMonth | null>(null);

  const { dataVersion } = useSyncStatus();
  useEffect(() => {
    void loadHistoryMonth(app.db, month).then(setH);
  }, [app, month, dataVersion]);

  // What the plan holds for each day of this month (after swaps and rest days).
  const plan = useMemo(() => {
    const m = new Map<string, Slot>();
    if (!h) return m;
    for (let ws = weekStartOf(month); ws < addMonths(month, 1); ws = addDays(ws, 7)) for (const s of resolveWeek(ws, h.days, h.overrides)) m.set(s.date, s);
    return m;
  }, [h, month]);

  if (!h) return <View style={{ flex: 1, backgroundColor: color.bg }} />;
  const doneBy = new Map(h.sessions.map((s) => [s.date, s]));
  const nameOf = (id: string | null) => h.days.find((d) => d.id === id)?.name ?? null;
  const monthName = new Date(`${month}T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const totalMin = h.sessions.reduce((n, s) => n + s.minutes, 0);
  const totalKg = h.sessions.reduce((n, s) => n + s.volumeKg, 0);

  // The selected day's card
  const done = doneBy.get(sel);
  const slot = plan.get(sel);
  const planned = slot?.dayId ? nameOf(slot.dayId) : null;
  let title = 'Rest day', meta = sel < today ? 'Rested' : 'Planned rest';
  if (done) {
    title = done.name;
    meta = `${done.minutes} min · ${u.vol(done.volumeKg)} ${u.label}`;
  } else if (planned) {
    title = planned;
    meta = sel > today ? 'Planned' : sel === today ? 'Today' : 'Not done. No harm done.';
  }

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <StatusBarShield />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 40, gap: 16 }}>
        <Rise style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back to Train" onPress={() => router.back()} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: color.surface1, alignItems: 'center', justifyContent: 'center' }}>
            <T v="strong" style={{ fontSize: 22, lineHeight: 26 }}>‹</T>
          </Pressable>
          <T v="title">History</T>
        </Rise>

        <Rise delay={60}>
          <View style={{ borderRadius: 26, backgroundColor: color.surface1, paddingTop: 10, paddingHorizontal: 12, paddingBottom: 16 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => setMonth(addMonths(month, -1))} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                <T v="strong" style={{ fontSize: 22 }}>‹</T>
              </Pressable>
              <T v="strong" style={{ fontFamily: font.extrabold, fontSize: 17 }}>{monthName}</T>
              <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => setMonth(addMonths(month, 1))} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                <T v="strong" style={{ fontSize: 22 }}>›</T>
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row', marginTop: 4 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {DOW.map((d, i) => <T key={i} v="label" style={{ flex: 1, textAlign: 'center', fontFamily: font.bold }}>{d[0]}</T>)}
            </View>
            <View style={{ marginTop: 8, flexDirection: 'row', flexWrap: 'wrap', rowGap: 6 }}>
              {monthCells(month).map((date, i) => {
                if (!date) return <View key={`b${i}`} style={{ width: `${100 / 7}%` }} />;
                const s = doneBy.get(date);
                const isToday = date === today;
                const sl = plan.get(date);
                const isPlanned = date > today && !!sl?.dayId;
                const label = `${dowName(date)} ${Number(date.slice(8))}${s ? `, ${s.name} done` : isToday ? ', today' : isPlanned ? `, ${nameOf(sl!.dayId)} planned` : ''}`;
                return (
                  <View key={date} style={{ width: `${100 / 7}%`, alignItems: 'center' }}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={label}
                      accessibilityState={{ selected: sel === date }}
                      onPress={() => setSel(date)}
                      style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: s ? color.pink : 'transparent', borderWidth: isToday ? 2 : sel === date ? 2 : 0, borderColor: isToday ? color.text : color.lime }}
                    >
                      <T v="strong" style={{ fontSize: 15, fontFamily: s || isToday ? font.extrabold : font.semibold, color: s ? '#000000' : date < today ? '#636366' : color.text }}>{Number(date.slice(8))}</T>
                      <View style={{ width: 4, height: 4, borderRadius: 2, marginTop: 1, backgroundColor: isPlanned ? '#636366' : 'transparent' }} />
                    </Pressable>
                  </View>
                );
              })}
            </View>
            <View style={{ marginTop: 12, flexDirection: 'row', justifyContent: 'center', gap: 16 }}>
              <Key swatch={<View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color.pink }} />} label="Trained" />
              <Key swatch={<View style={{ width: 10, height: 10, borderRadius: 5, borderWidth: 2, borderColor: color.text }} />} label="Today" />
              <Key swatch={<View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: '#636366' }} />} label="Planned" />
            </View>
          </View>
        </Rise>

        <Rise key={sel} delay={0}>
          <View style={{ borderRadius: 26, backgroundColor: color.surface1, paddingVertical: 16, paddingHorizontal: 18 }}>
            <T v="label" style={{ color: color.pink, fontFamily: font.bold, letterSpacing: 1 }}>{`${dowName(sel)}, ${new Date(`${sel}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}`.toUpperCase()}</T>
            <T v="title" style={{ fontSize: 24, lineHeight: 30, marginTop: 4 }}>{title}</T>
            <T v="body" style={{ marginTop: 2, fontSize: 14 }}>{meta}</T>
            {done ? <Button kind="secondary" label="Open workout" onPress={() => router.push({ pathname: '/done', params: { sessionId: done.id } })} style={{ marginTop: 12, height: 46 }} /> : null}
          </View>
        </Rise>

        <Rise delay={200}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[['Workouts', String(h.sessions.length)], ['Time', `${Math.floor(totalMin / 60)}h ${totalMin % 60}m`], [`Volume, ${u.label}`, u.vol(totalKg)]].map(([k, v]) => (
              <View key={k} style={{ flex: 1, borderRadius: 20, backgroundColor: color.surface1, paddingVertical: 12, paddingHorizontal: 14 }}>
                <T v="muted">{k}</T>
                <T v="title" style={{ fontSize: 22, lineHeight: 28 }}>{v}</T>
              </View>
            ))}
          </View>
        </Rise>
      </ScrollView>
    </View>
  );
}

const Key = ({ swatch, label }: { swatch: React.ReactNode; label: string }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
    {swatch}
    <T v="label" style={{ fontFamily: font.semibold }}>{label}</T>
  </View>
);
