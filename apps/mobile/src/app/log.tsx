import { localDate, ringFraction, sumNutrition } from '@fitness/stats';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { FormScroll, KeyboardFrame } from '../ui/Keyboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, G } from 'react-native-svg';
import { dayTotals, loadFavourites, loadFood, loadRecent, loadTargets, logMeal, searchFoods, toggleFavourite, type FoodRef } from '../food/db';
import { defaultPortion, defaultSlot, portionLabel, portionStep, scaleFood, type Slot } from '../food/portions';
import { useAppState } from '../state';
import { scheduleHealthSync } from '../health/runtime';
import { color, font } from '../theme';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Rise } from '../ui/Rise';
import { T } from '../ui/Text';
import { StatusBarShield } from '../ui/StatusBarShield';
import { Glyph } from '../ui/Glyphs';
import { parsePhrases, resolveMealText, type MealItem } from '../food/mealText';

interface Line {
  key: number;
  food: FoodRef;
  unit: string;
  /** Weight of one unit, in grams. */
  unitGrams: number;
  qty: number;
}

const SLOTS: Slot[] = ['breakfast', 'lunch', 'snack', 'dinner'];
const C_OUTER = 2 * Math.PI * 42;
const C_INNER = 2 * Math.PI * 27;

export default function Log() {
  const { addFoodId, name: prefill, slot: slotParam } = useLocalSearchParams<{ addFoodId?: string; name?: string; slot?: string }>();
  const { app } = useAppState();
  const insets = useSafeAreaInsets();
  const [now] = useState(() => new Date());
  const today = localDate(now);
  const [slot, setSlot] = useState<Slot>(() => (SLOTS.includes(slotParam as Slot) ? (slotParam as Slot) : defaultSlot(now.getHours())));
  const [query, setQuery] = useState(prefill ?? '');
  const [results, setResults] = useState<FoodRef[]>([]);
  const [meal, setMeal] = useState<MealItem[]>([]);
  const [favs, setFavs] = useState<FoodRef[]>([]);
  const [recent, setRecent] = useState<FoodRef[]>([]);
  const [lines, setLines] = useState<Line[]>([]);
  const [before, setBefore] = useState({ kcal: 0, protein: 0, carbs: 0, fat: 0 });
  const [targets, setTargets] = useState<{ kcal: number | null; protein: number | null }>({ kcal: null, protein: null });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  const loadLists = async () => {
    setFavs(await loadFavourites(app.db));
    setRecent(await loadRecent(app.db));
  };
  useEffect(() => {
    void loadLists();
    void dayTotals(app.db, today).then(setBefore);
    void loadTargets(app.db).then(setTargets);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once on open
  }, []);

  // TODO(phase 3): this box becomes "what did you eat?" and the server parses a typed or spoken meal into items
  // ("2 rotis, dal makhani, half bowl rice"), each one a catalog food and an amount. Until then it searches the foods on this phone.
  useEffect(() => {
    const mine = ++seq.current;
    void searchFoods(app.db, query).then((r) => mine === seq.current && setResults(r));
    // A whole meal typed in one go ("2 rotis, dal makhani, half bowl rice") is offered as a batch to add; a plain name is just a search.
    const phrases = parsePhrases(query);
    if (phrases.length >= 2 || (phrases.length === 1 && (phrases[0]!.qty !== 1 || phrases[0]!.unit !== null))) {
      void resolveMealText(app.db, query).then((m) => mine === seq.current && setMeal(m));
    } else {
      setMeal([]);
    }
  }, [app, query]);

  const add = (food: FoodRef) => {
    const p = defaultPortion(food);
    setLines((l) => [...l, { key: Date.now() + Math.random(), food, unit: p.unit, unitGrams: p.grams, qty: p.qty }]);
    setQuery('');
  };

  const addMeal = () => {
    const found = meal.filter((m): m is MealItem & { food: FoodRef } => m.food !== null);
    setLines((l) => [...l, ...found.map((m, i) => ({ key: Date.now() + i + Math.random(), food: m.food, unit: m.unit, unitGrams: m.unitGrams, qty: m.qty }))]);
    setQuery('');
    setMeal([]);
  };

  // Coming back from "make your own food": add the new food straight away.
  useEffect(() => {
    if (addFoodId) void loadFood(app.db, addFoodId).then((f) => f && add(f));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when a new id arrives
  }, [addFoodId]);

  const setQty = (key: number, qty: number) => setLines((l) => (qty <= 0 ? l.filter((x) => x.key !== key) : l.map((x) => (x.key === key ? { ...x, qty } : x))));
  const cycleUnit = (line: Line) => {
    const units = [...line.food.portions.map((p) => ({ unit: p.unit, grams: p.grams })), { unit: 'g', grams: 1 }];
    const i = units.findIndex((u) => u.unit === line.unit);
    const n = units[(i + 1) % units.length]!;
    setLines((l) => l.map((x) => (x.key === line.key ? { ...x, unit: n.unit, unitGrams: n.grams, qty: n.unit === 'g' ? 100 : 1 } : x)));
  };
  const star = async (food: FoodRef) => {
    await toggleFavourite(app.db, app.store, food.id);
    await loadLists();
    setResults(await searchFoods(app.db, query));
  };

  const nutrition = useMemo(() => lines.map((l) => scaleFood(l.food, l.qty * l.unitGrams)), [lines]);
  const total = sumNutrition(nutrition);
  const afterKcal = before.kcal + total.kcal;
  const afterProtein = before.protein + total.protein;
  const frac = (v: number, t: number | null) => ringFraction(v, t);

  const save = async () => {
    if (saving || lines.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      await logMeal(app.store, {
        date: today,
        eatenAt: Date.now(),
        slot,
        items: lines.map((l, i) => ({ foodId: l.food.id, name: l.food.name, amount: l.qty, unit: l.unit, grams: l.qty * l.unitGrams, kcal: nutrition[i]!.kcal, protein: nutrition[i]!.protein, carbs: nutrition[i]!.carbs, fat: nutrition[i]!.fat })),
      });
      scheduleHealthSync(app);
      router.back();
    } catch (e) {
      setSaving(false);
      setError(e instanceof Error ? e.message : 'Could not save. Try again.');
    }
  };

  const row = (f: FoodRef, key: string) => {
    const p = defaultPortion(f);
    const n = scaleFood(f, p.qty * p.grams);
    return (
      <View key={key} style={{ flexDirection: 'row', alignItems: 'center', borderRadius: 18, backgroundColor: color.surfaceDeep, borderWidth: 1, borderColor: '#1F1F21' }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Add ${f.name}`} onPress={() => add(f)} style={{ flex: 1, paddingVertical: 12, paddingLeft: 16, paddingRight: 8 }}>
          <T v="strong" style={{ fontSize: 15 }}>{f.name}</T>
          <T v="muted" style={{ marginTop: 2 }}>{portionLabel(p.qty, p.unit)} · {Math.round(n.kcal)} cal · {Math.round(n.protein)} g protein</T>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={f.favourite ? `Remove ${f.name} from favourites` : `Add ${f.name} to favourites`} accessibilityState={{ selected: f.favourite }} onPress={() => void star(f)} hitSlop={6} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <T v="strong" style={{ fontSize: 20, color: f.favourite ? color.lime : color.muted }}>{f.favourite ? '★' : '☆'}</T>
        </Pressable>
      </View>
    );
  };

  const time = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toLowerCase();

  return (
    <KeyboardFrame>
      <StatusBarShield />
      <FormScroll contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 260, gap: 14 }}>
        <Rise>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View>
              <T v="title" style={{ fontSize: 28 }}>Log {slot}</T>
              <T v="muted" style={{ fontSize: 14 }}>{time}</T>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => router.back()} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: color.surface1, alignItems: 'center', justifyContent: 'center' }}>
              <Glyph name="close" size={18} />
            </Pressable>
          </View>
          <View style={{ marginTop: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {SLOTS.map((s) => (
              <Chip key={s} label={s[0]!.toUpperCase() + s.slice(1)} selected={slot === s} onPress={() => setSlot(s)} />
            ))}
          </View>
        </Rise>

        <Rise delay={80}>
          <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: 22, backgroundColor: color.surface1, paddingHorizontal: 16 }}>
            <TextInput
              accessibilityLabel="Search foods"
              value={query}
              onChangeText={setQuery}
              placeholder="Search foods, like dal or roti"
              placeholderTextColor={color.muted}
              autoCorrect={false}
              style={{ flex: 1, height: 56, color: color.text, fontFamily: font.medium, fontSize: 17 }}
            />
            {query ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQuery('')} hitSlop={8}>
                <Glyph name="close" size={16} stroke={color.muted} />
              </Pressable>
            ) : (
              <Pressable accessibilityRole="button" accessibilityLabel="Scan a barcode" onPress={() => router.push('/scan')} hitSlop={8}>
                <Glyph name="scan" size={22} stroke={color.muted} width={2} />
              </Pressable>
            )}
          </View>
        </Rise>

        {lines.map((l, i) => {
          const n = nutrition[i]!;
          const step = portionStep(l.unit);
          return (
            <View key={l.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingLeft: 16, paddingRight: 10, borderRadius: 18, backgroundColor: color.surfaceDeep, borderWidth: 1, borderColor: '#1F1F21' }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T v="strong" style={{ fontSize: 15 }} numberOfLines={1}>{l.food.name}</T>
                <View style={{ marginTop: 4, flexDirection: 'row', gap: 10 }}>
                  <T v="label" style={{ color: color.lime, fontFamily: font.semibold, fontSize: 13 }}>{Math.round(n.kcal)} cal</T>
                  <T v="label" style={{ color: color.blue, fontFamily: font.semibold, fontSize: 13 }}>{Math.round(n.protein)} g protein</T>
                </View>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: 22, backgroundColor: color.surface2 }}>
                <Pressable accessibilityRole="button" accessibilityLabel={l.qty - step <= 0 ? `Remove ${l.food.name}` : `Less ${l.food.name}`} onPress={() => setQty(l.key, Number((l.qty - step).toFixed(2)))} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <Glyph name="minus" size={18} />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={`Change unit, now ${l.unit}`} onPress={() => cycleUnit(l)} style={{ minWidth: 62, alignItems: 'center' }}>
                  <T v="strong" style={{ fontSize: 13 }}>{portionLabel(l.qty, l.unit)}</T>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={`More ${l.food.name}`} onPress={() => setQty(l.key, Number((l.qty + step).toFixed(2)))} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <Glyph name="plus" size={18} />
                </Pressable>
              </View>
            </View>
          );
        })}

        {meal.some((m) => m.food) ? (
          <View style={{ borderRadius: 20, backgroundColor: color.surface1, borderWidth: 1, borderColor: color.limeTrack, padding: 14, gap: 8 }}>
            <T v="label" style={{ fontFamily: font.bold, letterSpacing: 1, color: color.lime }}>YOUR MEAL</T>
            {meal.map((m, i) => (
              <T key={i} v="body" style={{ fontSize: 15, color: m.food ? color.text : color.pink }}>
                {m.food ? `${m.food.name} · ${portionLabel(m.qty, m.unit)}${m.check ? ' (check the amount)' : ''}` : `No match for "${m.phrase}"`}
              </T>
            ))}
            <Button label={`Add ${meal.filter((m) => m.food).length} ${meal.filter((m) => m.food).length === 1 ? 'food' : 'foods'}`} onPress={addMeal} style={{ height: 46, marginTop: 4 }} />
          </View>
        ) : null}

        {query.trim() ? (
          <View style={{ gap: 8 }}>
            {results.map((f) => row(f, f.id))}
            {results.length === 0 && !meal.some((m) => m.food) ? <T v="body">No food matches "{query.trim()}".</T> : null}
            <Button kind="secondary" label="Make your own food" onPress={() => router.push({ pathname: '/custom-food', params: { name: query.trim() } })} />
            <Button kind="secondary" label="Build a recipe" onPress={() => router.push('/recipe')} />
          </View>
        ) : (
          <>
            {favs.length > 0 ? (
              <View style={{ gap: 8 }}>
                <T v="strong" style={{ fontSize: 13, color: color.muted }}>Favourites</T>
                {favs.map((f) => row(f, `fav-${f.id}`))}
              </View>
            ) : null}
            {recent.length > 0 ? (
              <View style={{ gap: 8 }}>
                <T v="strong" style={{ fontSize: 13, color: color.muted }}>Recent</T>
                {recent.map((f) => row(f, `rec-${f.id}`))}
              </View>
            ) : null}
            {favs.length === 0 && recent.length === 0 && lines.length === 0 ? <T v="body">Search above to add your first food. Tap ☆ to keep one as a favourite.</T> : null}
            <Button kind="secondary" label="Make your own food" onPress={() => router.push('/custom-food')} />
            <Button kind="secondary" label="Build a recipe" onPress={() => router.push('/recipe')} />
          </>
        )}
      </FormScroll>

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 18, paddingHorizontal: 20, paddingBottom: insets.bottom + 12, backgroundColor: color.nav, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderTopWidth: 1, borderTopColor: color.surface1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
          <Svg width={96} height={96} viewBox="0 0 100 100" accessibilityLabel={`After this meal: calories ${Math.round(frac(afterKcal, targets.kcal) * 100)} percent, protein ${Math.round(frac(afterProtein, targets.protein) * 100)} percent of target`}>
            <G fill="none" strokeWidth={11} strokeLinecap="round" transform="rotate(-90 50 50)">
              <Circle cx={50} cy={50} r={42} stroke="#2A3310" />
              <Circle cx={50} cy={50} r={42} stroke="#6B7F1F" strokeDasharray={`${C_OUTER * frac(afterKcal, targets.kcal)} ${C_OUTER}`} />
              <Circle cx={50} cy={50} r={42} stroke={color.lime} strokeDasharray={`${C_OUTER * frac(before.kcal, targets.kcal)} ${C_OUTER}`} />
              <Circle cx={50} cy={50} r={27} stroke="#0F2D3D" />
              <Circle cx={50} cy={50} r={27} stroke="#2A6F91" strokeDasharray={`${C_INNER * frac(afterProtein, targets.protein)} ${C_INNER}`} />
              <Circle cx={50} cy={50} r={27} stroke={color.blue} strokeDasharray={`${C_INNER * frac(before.protein, targets.protein)} ${C_INNER}`} />
            </G>
          </Svg>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T v="title" style={{ fontSize: 26 }}>+{Math.round(total.kcal).toLocaleString('en-US')} cal</T>
            <T v="muted" style={{ marginTop: 2, lineHeight: 20 }}>
              Day goes to {Math.round(afterKcal).toLocaleString('en-US')}{targets.kcal ? ` of ${targets.kcal.toLocaleString('en-US')}` : ''}
              {'\n'}Protein to {Math.round(afterProtein)}{targets.protein ? ` of ${targets.protein} g` : ' g'}
            </T>
          </View>
        </View>
        {error ? <T v="muted" style={{ color: color.danger, marginTop: 8 }}>{error}</T> : null}
        <Button label={saving ? 'Saving…' : `Add to ${slot}`} onPress={() => void save()} disabled={lines.length === 0 || saving} style={{ marginTop: 16 }} />
      </View>
    </KeyboardFrame>
  );
}
