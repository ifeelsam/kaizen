import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { FormScroll, KeyboardFrame, useScrollIntoViewOnFocus } from '../ui/Keyboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createCustomFood } from '../food/db';
import { labelToFood } from '../food/label';
import { Segmented } from '../ui/Segmented';
import { useAppState } from '../state';
import { color, font } from '../theme';
import { parseNumber } from '../ui/number';
import { Button } from '../ui/Button';
import { T } from '../ui/Text';
import { Glyph } from '../ui/Glyphs';

/** Make your own food: numbers per 100 g, and optionally one portion such as "1 katori = 170 g". */
export default function CustomFood() {
  const { name: prefill, barcode, label } = useLocalSearchParams<{ name?: string; barcode?: string; label?: string }>();
  const fromLabel = label === '1'; // typed in from a pack's nutrition label
  const [basis, setBasis] = useState<'per100' | 'perServing'>('per100');
  const [serving, setServing] = useState('');
  const { app } = useAppState();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState(prefill ?? '');
  const [v, setV] = useState({ kcal: '', protein: '', carbs: '', fat: '' });
  const [unit, setUnit] = useState('');
  const [grams, setGrams] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const field = (label: string, value: string, onChange: (t: string) => void, opts: { numeric?: boolean; placeholder?: string } = {}) => (
    <FoodField key={label} label={label} value={value} onChange={onChange} numeric={opts.numeric} placeholder={opts.placeholder} />
  );

  const save = async () => {
    const num = (t: string) => parseNumber(t) ?? Number.NaN;
    setSaving(true);
    setError(null);
    try {
      let food;
      if (fromLabel) {
        food = labelToFood({ name, basis, kcal: num(v.kcal), protein: num(v.protein), carbs: num(v.carbs), fat: num(v.fat), servingGrams: serving.trim() ? num(serving) : null });
      } else {
        const portions = unit.trim() || grams.trim() ? [{ unit: unit.trim(), grams: num(grams) }] : [];
        food = { name, kcal100: num(v.kcal), protein100: num(v.protein), carbs100: num(v.carbs), fat100: num(v.fat), portions };
      }
      const id = await createCustomFood(app.store, { ...food, barcode: barcode ?? null });
      router.dismissTo({ pathname: '/log', params: { addFoodId: id } });
    } catch (e) {
      setSaving(false);
      setError(e instanceof Error ? e.message : 'Could not save.');
    }
  };

  return (
    <KeyboardFrame>
      <FormScroll contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 140, gap: 16 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <T v="title" style={{ fontSize: 28 }}>{fromLabel ? 'From the label' : 'Your own food'}</T>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => router.back()} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: color.surface1, alignItems: 'center', justifyContent: 'center' }}>
            <Glyph name="close" size={18} />
          </Pressable>
        </View>
        <T v="body">{fromLabel ? 'Copy the numbers from the pack. Next time you scan it, it comes straight from this phone.' : 'Numbers for 100 g, from the pack or your own working. Add a portion so you can log it as "1 katori".'}</T>
        {fromLabel ? <Segmented label="The label shows" options={[{ value: 'per100', label: 'Per 100 g' }, { value: 'perServing', label: 'Per serving' }]} value={basis} onChange={setBasis} /> : null}
        {field('Name', name, setName, { placeholder: fromLabel ? 'Digestive biscuits' : 'Amma dal' })}
        {field(`Calories ${fromLabel && basis === 'perServing' ? 'per serving' : 'per 100 g'}`, v.kcal, (t) => setV({ ...v, kcal: t }), { numeric: true })}
        {field(`Protein ${fromLabel && basis === 'perServing' ? 'per serving' : 'per 100 g'}`, v.protein, (t) => setV({ ...v, protein: t }), { numeric: true })}
        {field(`Carbs ${fromLabel && basis === 'perServing' ? 'per serving' : 'per 100 g'}`, v.carbs, (t) => setV({ ...v, carbs: t }), { numeric: true })}
        {field(`Fat ${fromLabel && basis === 'perServing' ? 'per serving' : 'per 100 g'}`, v.fat, (t) => setV({ ...v, fat: t }), { numeric: true })}
        {fromLabel ? (
          field(basis === 'perServing' ? 'Serving size (grams)' : 'Serving size (grams, optional)', serving, setServing, { numeric: true, placeholder: '30' })
        ) : (
          <>
            <T v="strong" style={{ fontSize: 14, marginTop: 4 }}>A portion (optional)</T>
            {field('Portion name', unit, setUnit, { placeholder: 'katori' })}
            {field('Grams in one portion', grams, setGrams, { numeric: true, placeholder: '170' })}
          </>
        )}
      </FormScroll>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 12, backgroundColor: color.nav, gap: 8 }}>
        {error ? <T v="muted" style={{ color: color.danger }}>{error}</T> : null}
        <Button label={saving ? 'Saving…' : 'Save and add'} onPress={() => void save()} disabled={saving} />
      </View>
    </KeyboardFrame>
  );
}

function FoodField({ label, value, onChange, numeric, placeholder }: { label: string; value: string; onChange: (t: string) => void; numeric?: boolean; placeholder?: string }) {
  const focus = useScrollIntoViewOnFocus();
  return (
    <View style={{ gap: 6 }}>
      <T v="label">{label}</T>
      <TextInput
        ref={focus.ref}
        onFocus={focus.onFocus}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        keyboardType={numeric ? 'decimal-pad' : 'default'}
        placeholder={placeholder}
        placeholderTextColor={color.muted}
        style={{ height: 50, borderRadius: 16, backgroundColor: color.surface1, paddingHorizontal: 16, color: color.text, fontFamily: font.medium, fontSize: 16 }}
      />
    </View>
  );
}
