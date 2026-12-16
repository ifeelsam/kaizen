import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppState } from '../state';
import { scheduleHealthSync } from '../health/runtime';
import { color } from '../theme';
import { Button } from '../ui/Button';
import { NumberField } from '../ui/NumberField';
import { fmtWeight, toKg, weightLabel } from '../units/convert';
import { T } from '../ui/Text';
import { Glyph } from '../ui/Glyphs';

/** One number: today's weight, in your unit (stored as kg). Starts from your last weigh-in. */
export default function WeighIn() {
  const { app, units } = useAppState();
  const insets = useSafeAreaInsets();
  const [value, setValue] = useState(units === 'imperial' ? 154 : 70); // in the user's unit
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void app.db.all<{ weight_kg: number }>('SELECT weight_kg FROM weigh_ins WHERE deleted = 0 ORDER BY measured_at DESC LIMIT 1').then((r) => r[0] && setValue(Number(fmtWeight(r[0].weight_kg, units))));
  }, [app, units]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await app.store.insert('weigh_ins', { measured_at: Date.now(), weight_kg: toKg(value, units), source: 'manual' });
      scheduleHealthSync(app);
      router.back();
    } catch (e) {
      setSaving(false);
      setError(e instanceof Error ? e.message : 'Could not save.');
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: color.bg, paddingTop: insets.top + 12, paddingHorizontal: 20, gap: 20 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <T v="title" style={{ fontSize: 28 }}>Weigh-in</T>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => router.back()} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: color.surface1, alignItems: 'center', justifyContent: 'center' }}>
          <Glyph name="close" size={18} />
        </Pressable>
      </View>
      <T v="body">Weigh at about the same time each day if you can. One heavy day barely moves your trend.</T>
      <NumberField label="Weight" value={value} onChange={setValue} min={units === 'imperial' ? 66 : 30} max={units === 'imperial' ? 660 : 300} step={0.1} decimals={1} unit={weightLabel(units)} />
      {error ? <T v="muted" style={{ color: color.danger }}>{error}</T> : null}
      <View style={{ flex: 1 }} />
      <Button label={saving ? 'Saving…' : 'Save'} onPress={() => void save()} disabled={saving} style={{ marginBottom: insets.bottom + 12 }} />
    </View>
  );
}
