import { addDays, adaptiveMaintenance, localDate, loggingConsistency, measurementTrends, paceStatus, suggestTarget, ringFraction, trendRatePerWeek, trendWeight, weekStartOf, workoutStreak, workoutsInRecentWeeks, type MeasurementTrend } from '@fitness/stats';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSyncStatus } from '../../sync/useSync';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, G, Line, Polyline, Text as SvgText } from 'react-native-svg';
import { chartGeometry } from '../../progress/chart';
import { KIND_LABEL, loadMeasurements } from '../../progress/measurements';
import { useAppState } from '../../state';
import { color } from '../../theme';
import { loadProgress, loadWeekRings, type ProgressData } from '../../today/queries';
import { Button } from '../../ui/Button';
import { Rings } from '../../ui/Rings';
import { Rise } from '../../ui/Rise';
import { T } from '../../ui/Text';
import { StatusBarShield } from '../../ui/StatusBarShield';
import { useUnits } from '../../units/useUnits';
import { fmtLength, lengthLabel } from '../../units/convert';
import { dismissedSuggestion, dismissSuggestion, saveSettings } from '../../settings/db';
import { GearIcon } from '../../ui/GearIcon';

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const DOW_FULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const short = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

export default function Progress() {
  const { app } = useAppState();
  const insets = useSafeAreaInsets();
  const u = useUnits();
  const [data, setData] = useState<ProgressData | null>(null);
  const [week, setWeek] = useState<{ date: string; kcal: number; protein: number; steps: number }[]>([]);
  const [width, setWidth] = useState(314);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const today = localDate(new Date());
  const [body, setBody] = useState<MeasurementTrend[]>([]);

  const load = useCallback(async () => {
    const t = localDate(new Date());
    setData(await loadProgress(app.db, t));
    setWeek(await loadWeekRings(app.db, weekStartOf(t)));
    setDismissed(await dismissedSuggestion(app.db));
    setBody(measurementTrends(await loadMeasurements(app.db)));
  }, [app]);
  const { dataVersion } = useSyncStatus(); // a sync that brought in rows reloads the screen
  useEffect(() => void load(), [load, dataVersion]); // also on mount: the focus effect alone does not fire for the first screen after onboarding
  useFocusEffect(useCallback(() => void load(), [load]));

  const view = useMemo(() => {
    if (!data) return null;
    const series = trendWeight(data.weighings);
    const first = series[0];
    const last = series[series.length - 1];
    const rate = trendRatePerWeek(series);
    const p = data.profile;
    const pace = first && last && p ? paceStatus({ startKg: first.weightKg, startDate: first.date, goal: p.goal, goalKg: p.goalKg, paceKgPerWeek: p.paceKgPerWeek, trendKg: last.trendKg, today }) : null;
    const span = first && last ? Math.round((Date.parse(last.date) - Date.parse(first.date)) / 86_400_000) : 0;
    const stats = data.program ? { today, programStart: data.program.startedOn, days: data.program.days, overrides: data.overrides, doneDates: data.doneDates, pastPlans: data.pastPlans } : null;
    return {
      series, first, last, rate, pace, span,
      streak: stats ? workoutStreak(stats) : { current: 0, best: 0 },
      recent: stats ? workoutsInRecentWeeks(stats, 3) : { planned: 0, done: 0 },
      food: loggingConsistency(data.mealDates, today),
      // What you really burn, from what you ate and how the trend moved; null until there are about three weeks of both.
      maintenance: adaptiveMaintenance(series, data.foodDays),
    };
  }, [data, today]);

  if (!data || !view) return <View style={{ flex: 1, backgroundColor: color.bg }} />;
  const { series, first, last, rate, pace, span, streak, recent, food, maintenance } = view;
  const p = data.profile;
  const suggestion = p ? suggestTarget({ maintenance, goal: p.goal, paceKgPerWeek: p.paceKgPerWeek, sex: p.sex ?? 'male', currentKcal: p.kcal }) : null;
  const kcalText = (n: number) => n.toLocaleString('en-US');
  const acceptSuggestion = async () => {
    if (!p || !suggestion) return;
    await saveSettings(app.store, p.id, { kcal: suggestion.kcal });
    await load();
  };
  const declineSuggestion = async () => {
    if (!suggestion) return;
    await dismissSuggestion(app.db, suggestion.kcal);
    setDismissed(suggestion.kcal);
  };

  const subtitle = rate === null ? 'Weigh in over a week or two to see your trend' : Math.abs(rate) < 0.05 ? `Holding steady since ${short(first!.date)}` : `${rate < 0 ? 'Losing' : 'Gaining'} ${u.fixed(Math.abs(rate), 2)} ${u.label} a week since ${short(first!.date)}`;
  const paceText = pace ? (Math.abs(pace.behindKg) < 0.05 ? 'On target pace.' : pace.behindKg > 0 ? `${u.fixed(pace.behindKg, 1)} ${u.label} behind target pace.` : `${u.fixed(Math.abs(pace.behindKg), 1)} ${u.label} ahead of target pace.`) + (span < 14 ? ' Too early to read much into it.' : '') : '';
  const delta = last && first ? last.trendKg - first.weightKg : 0;

  const geo = chartGeometry({
    points: series, width, height: 170, padX: 12, padTop: 12, padBottom: 26,
    target: pace && first && last ? { fromDate: first.date, fromKg: first.weightKg, toDate: last.date > today ? last.date : today, toKg: pace.expectedKg } : null,
  });

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <StatusBarShield />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 32, gap: 18 }}>
      <Rise>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <T v="title">Progress</T>
            <T v="body" style={{ color: color.muted }}>{subtitle}</T>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Edit goal and targets" onPress={() => router.push('/settings')} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: color.surface1, alignItems: 'center', justifyContent: 'center' }}>
            <GearIcon />
          </Pressable>
        </View>
      </Rise>

      <Rise delay={80}>
        <View style={{ borderRadius: 26, backgroundColor: color.surface1, paddingTop: 18, paddingHorizontal: 18, paddingBottom: 14 }}>
          {last ? (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
                <T v="title" style={{ fontSize: 40, lineHeight: 51, letterSpacing: -1.2 }}>{u.fixed(last.trendKg, 1)}<T v="muted" style={{ fontSize: 16 }}> {u.label}</T></T>
                {series.length > 1 ? (
                  <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: color.surface2 }}>
                    <T v="strong" style={{ fontSize: 13 }}>{delta > 0 ? '+' : '−'}{u.fixed(Math.abs(delta), 1)} {u.label}</T>
                  </View>
                ) : null}
              </View>
              {paceText ? <T v="body" style={{ marginTop: 6, fontSize: 14 }}>{paceText}</T> : null}
              <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ marginTop: 10 }}>
                {geo ? (
                  <Svg width={width} height={170} accessibilityRole="image" accessibilityLabel={`Weight trend from ${u.w(first!.weightKg)} to ${u.fixed(last.trendKg, 1)} ${u.units === 'imperial' ? 'pounds' : 'kilograms'}`}>
                    <G stroke={color.surface2} strokeWidth={1}>
                      {geo.ticks.map((t, i) => <Line key={i} x1={0} x2={width} y1={t.y} y2={t.y} />)}
                    </G>
                    {geo.target ? <Line {...geo.target} stroke={color.lime} strokeWidth={2.5} strokeDasharray="5 6" strokeLinecap="round" /> : null}
                    <G fill="#48484A">{geo.dots.map((d, i) => <Circle key={i} cx={d.x} cy={d.y} r={3.5} />)}</G>
                    {geo.trend.length > 1 ? <Polyline points={geo.trend.map((q) => `${q.x},${q.y}`).join(' ')} fill="none" stroke={color.text} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" /> : null}
                    <Circle cx={geo.trend[geo.trend.length - 1]!.x} cy={geo.trend[geo.trend.length - 1]!.y} r={7} fill={color.text} stroke={color.surface1} strokeWidth={3} />
                    <SvgText x={12} y={164} fill={color.muted} fontSize={11} fontWeight="600">{short(geo.firstDate)}</SvgText>
                    {geo.firstDate !== geo.lastDate ? <SvgText x={width - 12} y={164} fill={color.muted} fontSize={11} fontWeight="600" textAnchor="end">{geo.lastDate === today ? 'Today' : short(geo.lastDate)}</SvgText> : null}
                  </Svg>
                ) : null}
              </View>
              <View style={{ marginTop: 4, flexDirection: 'row', gap: 16 }}>
                <Legend swatch={<View style={{ width: 14, height: 4, borderRadius: 2, backgroundColor: color.text }} />} label="Trend" />
                {geo?.target ? <Legend swatch={<View style={{ width: 14, borderTopWidth: 2.5, borderStyle: 'dashed', borderColor: color.lime }} />} label="Target pace" /> : null}
              </View>
            </>
          ) : (
            <View style={{ gap: 12 }}>
              <T v="strong">Your trend starts with a weigh-in</T>
              <T v="body">A weight a day, or a few a week, is enough. One heavy day barely moves the line.</T>
              <Button label="Weigh in" onPress={() => router.push('/weigh-in')} />
            </View>
          )}
        </View>
      </Rise>

      {last ? (
        <Rise delay={240}>
          <View style={{ borderRadius: 26, backgroundColor: color.surface1, paddingVertical: 16, paddingHorizontal: 18, gap: 4 }}>
            <T v="label" style={{ fontFamily: 'PlusJakartaSans_700Bold', letterSpacing: 1, color: color.lime }}>WHAT YOU REALLY BURN</T>
            {maintenance ? (
              <>
                <T v="title" style={{ fontSize: 30, lineHeight: 38 }}>{kcalText(maintenance.kcal)}<T v="muted" style={{ fontSize: 15 }}> kcal a day</T></T>
                <T v="muted">Worked out from {maintenance.loggedDays} days of food and how your trend weight moved.</T>
                {suggestion && suggestion.kcal !== dismissed ? (
                  <View style={{ marginTop: 10, gap: 10 }}>
                    <T v="body" style={{ fontSize: 14 }}>
                      {p?.kcal ? `To keep your pace, your target would be ${kcalText(suggestion.kcal)} kcal. It is ${kcalText(p.kcal)} now.` : `To keep your pace, a target of ${kcalText(suggestion.kcal)} kcal would fit.`}
                      {suggestion.clamped ? ' That is the lowest we suggest.' : ''}
                    </T>
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <Button label={`Change to ${kcalText(suggestion.kcal)}`} onPress={() => void acceptSuggestion()} style={{ flex: 1, height: 46 }} />
                      <Button label="Not now" kind="secondary" onPress={() => void declineSuggestion()} style={{ height: 46 }} />
                    </View>
                  </View>
                ) : null}
              </>
            ) : (
              <T v="body" style={{ fontSize: 14 }}>After about three weeks of weighing in and logging food, this shows what you really burn and can suggest a better calorie target.</T>
            )}
          </View>
        </Rise>
      ) : null}

      <Rise delay={400}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <T v="h2" style={{ fontSize: 19 }}>Your week</T>
          <T v="muted">calories · protein · steps</T>
        </View>
        <View style={{ marginTop: 10, flexDirection: 'row', justifyContent: 'space-between' }}>
          {week.map((d, i) => {
            const f: [number, number, number] = [ringFraction(d.kcal, p?.kcal ?? null), ringFraction(d.protein, p?.protein ?? null), ringFraction(d.steps, p?.stepsTarget ?? 5000)];
            const isToday = d.date === today;
            return (
              <View key={d.date} style={{ alignItems: 'center', gap: 4 }}>
                <Rings size={44} mini fractions={f} label={`${DOW_FULL[i]}: calories ${Math.round(f[0] * 100)}%, protein ${Math.round(f[1] * 100)}%, steps ${Math.round(f[2] * 100)}%`} />
                <T v="label" style={{ color: isToday ? color.text : color.muted, fontFamily: isToday ? 'PlusJakartaSans_800ExtraBold' : 'PlusJakartaSans_600SemiBold' }}>{DAY_LETTERS[i]}</T>
              </View>
            );
          })}
        </View>
      </Rise>

      <Rise delay={700}>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Tile label="Workouts" value={String(recent.done)} of={` of ${recent.planned}`} sub="last 3 weeks" />
          <Tile label="Food logged" value={String(food.logged)} of={` of ${food.of}`} sub="last 7 days" />
        </View>
        <View style={{ marginTop: 10, flexDirection: 'row', gap: 10 }}>
          <Tile label="Workout streak" value={String(streak.current)} of={streak.current === 1 ? ' week' : ' weeks'} sub={`best ${streak.best}`} />
        </View>
      </Rise>

      <Rise delay={700}>
        <Pressable accessibilityRole="button" accessibilityLabel="Measurements" onPress={() => router.push('/measure')} style={{ borderRadius: 26, backgroundColor: color.surface1, paddingVertical: 16, paddingHorizontal: 18, gap: 10 }}>
          <T v="h2" style={{ fontSize: 19 }}>Measurements</T>
          {body.length === 0 ? <T v="body" style={{ fontSize: 14 }}>Waist, arm and the rest: a tape measure shows changes the scale misses. Tap to add one.</T> : null}
          {body.map((t) => (
            <View key={t.kind} style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
              <T v="muted" style={{ flex: 1 }}>{KIND_LABEL[t.kind]}</T>
              {t.change !== null ? <T v="muted" style={{ fontSize: 13 }}>{t.change > 0 ? '+' : t.change < 0 ? '−' : '±'}{fmtLength(Math.abs(t.change), u.units)}</T> : null}
              <T v="strong">{fmtLength(t.latest, u.units)} {lengthLabel(u.units)}</T>
            </View>
          ))}
        </Pressable>
        <View style={{ marginTop: 10 }}>
          <Button label="Progress photos" kind="secondary" onPress={() => router.push('/photos')} />
        </View>
      </Rise>
      </ScrollView>
    </View>
  );
}

const Legend = ({ swatch, label }: { swatch: React.ReactNode; label: string }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
    {swatch}
    <T v="label" style={{ color: color.muted2 }}>{label}</T>
  </View>
);

const Tile = ({ label, value, of, sub }: { label: string; value: string; of: string; sub: string }) => (
  <View style={{ flex: 1, borderRadius: 20, backgroundColor: color.surface1, paddingVertical: 14, paddingHorizontal: 16 }}>
    <T v="muted" style={{ fontSize: 13 }}>{label}</T>
    <T v="title" style={{ fontSize: 26, lineHeight: 33 }}>{value}<T v="muted" style={{ fontSize: 15 }}>{of}</T></T>
    <T v="muted" style={{ fontSize: 12 }}>{sub}</T>
  </View>
);
