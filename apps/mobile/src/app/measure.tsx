import { MEASUREMENT_KINDS, measurementTrends, type MeasurementKind } from '@fitness/stats';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Polyline } from 'react-native-svg';
import { chartGeometry } from '../progress/chart';
import { KIND_LABEL, loadMeasurements } from '../progress/measurements';
import { useAppState } from '../state';
import { color, radius } from '../theme';
import { fmtLength, lengthLabel, toCm } from '../units/convert';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Glyph } from '../ui/Glyphs';
import { NumberField } from '../ui/NumberField';
import { T } from '../ui/Text';

const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
/** Where the number starts before you have ever entered one, in cm. */
const START: Record<MeasurementKind, number> = { waist: 80, hips: 95, chest: 95, arm: 32, thigh: 55 };

/** Tape-measure numbers by date: add one, see how it has moved, delete a wrong one. */
export default function Measure() {
  const { app, units } = useAppState();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ kind?: MeasurementKind }>();
  const [kind, setKind] = useState<MeasurementKind>(params.kind ?? 'waist');
  const [rows, setRows] = useState<Awaited<ReturnType<typeof loadMeasurements>>>([]);
  const [typed, setTyped] = useState<number | null>(null); // in the user's unit; null = the last value
  const [width, setWidth] = useState(314);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => setRows(await loadMeasurements(app.db)), [app]);
  useFocusEffect(useCallback(() => void load(), [load]));

  const mine = rows.filter((r) => r.kind === kind);
  const value = typed ?? Number(fmtLength(mine[0]?.cm ?? START[kind], units));
  const series = measurementTrends(rows).find((t) => t.kind === kind)?.series ?? [];
  const points = series.map((p) => ({ date: p.date, weightKg: p.cm, trendKg: p.cm })); // the chart only needs a date and a number
  const geo = series.length > 1 ? chartGeometry({ points, target: null, width, height: 120, padX: 8, padTop: 10, padBottom: 10 }) : null;

  const save = async () => {
    setSaving(true);
    await app.store.insert('measurements', { measured_at: Date.now(), kind, value_cm: toCm(value, units) });
    setTyped(null);
    await load();
    setSaving(false);
  };
  const remove = (id: string, label: string) =>
    Alert.alert('Delete measurement?', label, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void app.store.remove('measurements', id).then(load) },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: insets.bottom + 24, gap: 18 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <T v="title" style={{ fontSize: 28 }}>Measurements</T>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => router.back()} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: color.surface1, alignItems: 'center', justifyContent: 'center' }}>
            <Glyph name="close" size={18} />
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {MEASUREMENT_KINDS.map((k) => <Chip key={k} label={KIND_LABEL[k]} selected={k === kind} onPress={() => (setKind(k), setTyped(null))} />)}
        </View>
        <NumberField key={kind} label={KIND_LABEL[kind]} value={value} onChange={setTyped} min={units === 'imperial' ? 4 : 10} max={units === 'imperial' ? 120 : 300} step={units === 'imperial' ? 0.25 : 0.5} decimals={units === 'imperial' ? 2 : 1} unit={lengthLabel(units)} />
        <Button label={saving ? 'Saving…' : 'Save'} onPress={() => void save()} disabled={saving} />
        {geo ? (
          <View onLayout={(e) => setWidth(e.nativeEvent.layout.width - 24)} style={{ borderRadius: radius.card, backgroundColor: color.surface1, padding: 12 }}>
            <Svg width={width} height={120} accessibilityRole="image" accessibilityLabel={`${KIND_LABEL[kind]} from ${fmtLength(series[0]!.cm, units)} to ${fmtLength(series[series.length - 1]!.cm, units)} ${lengthLabel(units)}`}>
              <Polyline points={geo.trend.map((q) => `${q.x},${q.y}`).join(' ')} fill="none" stroke={color.text} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
              {geo.trend.map((q, i) => <Circle key={i} cx={q.x} cy={q.y} r={3.5} fill={color.text} />)}
            </Svg>
          </View>
        ) : null}
        <View style={{ gap: 8 }}>
          {mine.map((r) => (
            <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, backgroundColor: color.surface1, paddingLeft: 16, paddingRight: 6, height: 56 }}>
              <T v="strong">{fmtLength(r.cm, units)} {lengthLabel(units)}</T>
              <T v="muted" style={{ flex: 1 }}>{day(r.date)}</T>
              <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${fmtLength(r.cm, units)} from ${day(r.date)}`} onPress={() => remove(r.id, `${KIND_LABEL[kind]} ${fmtLength(r.cm, units)} ${lengthLabel(units)}, ${day(r.date)}`)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                <Glyph name="close" size={16} />
              </Pressable>
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
