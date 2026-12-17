import { sumNutrition } from '@fitness/stats';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createCustomFood, searchFoods, type FoodRef } from '../food/db';
import { scaleFood } from '../food/portions';
import { buildRecipe, type RecipeIngredient } from '../food/recipe';
import { useAppState } from '../state';
import { color, font } from '../theme';
import { Button } from '../ui/Button';
import { Glyph } from '../ui/Glyphs';
import { FormScroll, KeyboardFrame, useScrollIntoViewOnFocus } from '../ui/Keyboard';
import { NumberField } from '../ui/NumberField';
import { parseNumber } from '../ui/number';
import { T } from '../ui/Text';

interface Row extends RecipeIngredient {
  key: number;
  text: string;
}

/** Build a dish from foods: what goes in, what it weighs when cooked, how many it makes. Saved as a food of your own. */
export default function Recipe() {
  const { app } = useAppState();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<FoodRef[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [cooked, setCooked] = useState('');
  const [servings, setServings] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const seq = useRef(0);
  const nameFocus = useScrollIntoViewOnFocus();

  useEffect(() => {
    const mine = ++seq.current;
    void searchFoods(app.db, query, 6).then((r) => mine === seq.current && setFound(r));
  }, [app, query]);

  const add = (food: FoodRef) => {
    const first = food.portions[0];
    const grams = first ? first.grams : 100;
    setRows((r) => [...r, { key: Date.now() + Math.random(), food, grams, text: String(grams) }]);
    setQuery('');
  };
  const setGrams = (key: number, text: string) => setRows((r) => r.map((x) => (x.key === key ? { ...x, text, grams: parseNumber(text) ?? 0 } : x)));

  const raw = rows.reduce((n, r) => n + r.grams, 0);
  const cookedGrams = cooked.trim() ? (parseNumber(cooked) ?? 0) : null;
  const total = useMemo(() => sumNutrition(rows.map((r) => scaleFood(r.food, r.grams))), [rows]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const r = buildRecipe({ name, ingredients: rows, cookedGrams, servings });
      const id = await createCustomFood(app.store, { ...r.food, recipe: r.recipeJson });
      router.dismissTo({ pathname: '/log', params: { addFoodId: id } });
    } catch (e) {
      setSaving(false);
      setError(e instanceof Error ? e.message : 'Could not save.');
    }
  };

  return (
    <KeyboardFrame>
      <FormScroll contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 170, gap: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <T v="title" style={{ fontSize: 28 }}>Recipe</T>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => router.back()} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: color.surface1, alignItems: 'center', justifyContent: 'center' }}>
            <Glyph name="close" size={18} />
          </Pressable>
        </View>
        <T v="body">Add what goes in, in grams as you put it in the pot, and what the finished dish weighs. Then log it by the serving.</T>

        <View style={{ gap: 6 }}>
          <T v="label">Name</T>
          <TextInput ref={nameFocus.ref} onFocus={nameFocus.onFocus} accessibilityLabel="Recipe name" value={name} onChangeText={setName} placeholder="Amma's khichdi" placeholderTextColor={color.muted} style={{ height: 50, borderRadius: 16, backgroundColor: color.surface1, paddingHorizontal: 16, color: color.text, fontFamily: font.medium, fontSize: 16 }} />
        </View>

        <View style={{ gap: 6 }}>
          <T v="label">Add an ingredient</T>
          <TextInput accessibilityLabel="Search ingredients" value={query} onChangeText={setQuery} placeholder="Search foods, like rice or dal" placeholderTextColor={color.muted} autoCorrect={false} style={{ height: 50, borderRadius: 16, backgroundColor: color.surface1, paddingHorizontal: 16, color: color.text, fontFamily: font.medium, fontSize: 16 }} />
          {query.trim() ? (
            <View style={{ gap: 6 }}>
              {found.map((f) => (
                <Pressable key={f.id} accessibilityRole="button" accessibilityLabel={`Add ${f.name}`} onPress={() => add(f)} style={{ paddingVertical: 12, paddingHorizontal: 16, borderRadius: 16, backgroundColor: color.surfaceDeep }}>
                  <T v="strong" style={{ fontSize: 15 }}>{f.name}</T>
                </Pressable>
              ))}
              {found.length === 0 ? <T v="muted">No food matches "{query.trim()}".</T> : null}
            </View>
          ) : null}
        </View>

        {rows.map((r) => (
          <View key={r.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 18, backgroundColor: color.surfaceDeep }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T v="strong" style={{ fontSize: 15 }} numberOfLines={1}>{r.food.name}</T>
              <T v="muted">{Math.round(scaleFood(r.food, r.grams).kcal)} cal</T>
            </View>
            <TextInput accessibilityLabel={`Grams of ${r.food.name}`} value={r.text} onChangeText={(t) => setGrams(r.key, t)} keyboardType="decimal-pad" style={{ width: 84, height: 44, borderRadius: 14, backgroundColor: color.surface2, textAlign: 'center', color: color.text, fontFamily: font.bold, fontSize: 16 }} />
            <T v="muted">g</T>
            <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${r.food.name}`} onPress={() => setRows((x) => x.filter((y) => y.key !== r.key))} hitSlop={8} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: color.surface2, alignItems: 'center', justifyContent: 'center' }}>
              <Glyph name="close" size={14} />
            </Pressable>
          </View>
        ))}

        {rows.length > 0 ? (
          <>
            <View style={{ gap: 6 }}>
              <T v="label">Cooked weight in grams (optional)</T>
              <TextInput accessibilityLabel="Cooked weight in grams" value={cooked} onChangeText={setCooked} keyboardType="decimal-pad" placeholder={`${Math.round(raw)} (same as what went in)`} placeholderTextColor={color.muted} style={{ height: 50, borderRadius: 16, backgroundColor: color.surface1, paddingHorizontal: 16, color: color.text, fontFamily: font.medium, fontSize: 16 }} />
              <T v="muted">Weigh the finished dish. Rice and dal soak up water, so it is usually much more than what went in.</T>
            </View>
            <NumberField label="Makes servings" value={servings} onChange={setServings} min={1} max={100} />
            <View style={{ borderRadius: 20, backgroundColor: color.surface1, padding: 16, gap: 4 }}>
              <T v="label" style={{ fontFamily: font.bold, letterSpacing: 1, color: color.lime }}>THE WHOLE DISH</T>
              <T v="strong">{Math.round(total.kcal)} cal · {Math.round(total.protein)} g protein</T>
              <T v="muted">{Math.round(total.kcal / servings)} cal and {Math.round(total.protein / servings)} g protein per serving</T>
            </View>
          </>
        ) : null}
      </FormScroll>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 12, backgroundColor: color.nav, gap: 8 }}>
        {error ? <T v="muted" style={{ color: color.danger }}>{error}</T> : null}
        <Button label={saving ? 'Saving…' : 'Save and add'} onPress={() => void save()} disabled={saving || rows.length === 0} />
      </View>
    </KeyboardFrame>
  );
}
