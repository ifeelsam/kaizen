import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppState } from '../state';
import { scheduleHealthSync } from '../health/runtime';
import { color } from '../theme';
import { Button } from '../ui/Button';
import { NumberField } from '../ui/NumberField';
import { T } from '../ui/Text';

/** One number: today's weight in kg. Starts from your last weigh-in. */
export default function WeighIn() {
  const { app } = useAppState();
  const insets = useSafeAreaInsets();
  const [kg, setKg] = useState(70);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void app.db.all<{ weight_kg: number }>('SELECT weight_kg FROM weigh_ins WHERE deleted = 0 ORDER BY measured_at DESC LIMIT 1').then((r) => r[0] && setKg(r[0].weight_kg));
  }, [app]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await app.store.insert('weigh_ins', { measured_at: Date.now(), weight_kg: kg, source: 'manual' });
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
          <T v="strong" style={{ fontSize: 18 }}>✕</T>
        </Pressable>
      </View>
      <T v="body">Weigh at about the same time each day if you can. One heavy day barely moves your trend.</T>
      <NumberField label="Weight" value={kg} onChange={setKg} min={30} max={300} step={0.1} decimals={1} unit="kg" />
      {error ? <T v="muted" style={{ color: color.danger }}>{error}</T> : null}
      <View style={{ flex: 1 }} />
      <Button label={saving ? 'Saving…' : 'Save'} onPress={() => void save()} disabled={saving} style={{ marginBottom: insets.bottom + 12 }} />
    </View>
  );
}
