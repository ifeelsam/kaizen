import { MUSCLE_GROUPS, searchLibrary, type LibraryExercise } from '@fitness/stats';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Modal, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppState } from '../state';
import { color, font } from '../theme';
import { cap } from '../train/format';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { ExercisePicture } from '../ui/ExercisePicture';
import { Glyph } from '../ui/Glyphs';
import { T } from '../ui/Text';
import { loadLibrary, WELL_KNOWN } from './library';

/** Search the exercise library and tick as many as you want. Mounted only while open, so it always starts fresh. */
export function ExercisePicker({ dayName, already, room, onAdd, onClose }: { dayName: string; already: string[]; room: number; onAdd: (picked: LibraryExercise[]) => void; onClose: () => void }) {
  const { app } = useAppState();
  const insets = useSafeAreaInsets();
  const [all, setAll] = useState<LibraryExercise[] | null>(null);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<string | null>(null);
  const [picked, setPicked] = useState<LibraryExercise[]>([]);
  useEffect(() => void loadLibrary(app.db).then(setAll), [app]);
  const found = useMemo(() => (all ? searchLibrary(all, query, group, WELL_KNOWN) : []), [all, query, group]);
  const full = picked.length >= room;
  const toggle = (e: LibraryExercise) => setPicked((p) => (p.some((x) => x.id === e.id) ? p.filter((x) => x.id !== e.id) : p.length < room ? [...p, e] : p));

  return (
    <Modal visible animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: color.bg }}>
        <View style={{ paddingTop: insets.top + 12, paddingHorizontal: 20, gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <T v="title" style={{ fontSize: 28 }}>Add exercises</T>
              <T v="muted" numberOfLines={1}>To {dayName}</T>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: color.surface1, alignItems: 'center', justifyContent: 'center' }}>
              <Glyph name="close" size={18} />
            </Pressable>
          </View>
          <TextInput
            accessibilityLabel="Search exercises"
            value={query}
            onChangeText={setQuery}
            placeholder="Search by name, muscle or equipment"
            placeholderTextColor={color.muted}
            autoCorrect={false}
            returnKeyType="search"
            style={{ height: 50, borderRadius: 25, backgroundColor: color.surface1, paddingHorizontal: 20, color: color.text, fontFamily: font.medium, fontSize: 16 }}
          />
        </View>
        <View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 14, gap: 8 }}>
            <Chip label="All" selected={group === null} onPress={() => setGroup(null)} />
            {MUSCLE_GROUPS.map((g) => <Chip key={g.id} label={g.label} selected={group === g.id} onPress={() => setGroup(group === g.id ? null : g.id)} />)}
          </ScrollView>
        </View>
        <FlatList
          data={found}
          keyExtractor={(e) => e.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          initialNumToRender={9}
          windowSize={5}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, gap: 8 }}
          ListEmptyComponent={all ? <T v="body" style={{ paddingTop: 12 }}>Nothing matches. Try fewer words or another muscle.</T> : undefined}
          renderItem={({ item: e }) => {
            const here = already.includes(e.id);
            const on = here || picked.some((x) => x.id === e.id);
            return (
              <Pressable
                accessibilityRole="checkbox"
                accessibilityLabel={e.name}
                accessibilityState={{ checked: on, disabled: here || (full && !on) }}
                disabled={here || (full && !on)}
                onPress={() => toggle(e)}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, paddingRight: 14, borderRadius: 20, backgroundColor: color.surface1, opacity: here || (full && !on) ? 0.45 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] })}
              >
                <ExercisePicture exerciseId={e.id} iconSize={22} style={{ width: 56, height: 56, borderRadius: 14 }} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T v="strong" style={{ fontSize: 15 }} numberOfLines={2}>{e.name}</T>
                  <T v="muted" numberOfLines={1}>{here ? 'Already in this day' : [e.primary.map(cap).join(', '), e.equipment ? cap(e.equipment) : null].filter(Boolean).join(' · ')}</T>
                </View>
                <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? color.pink : 'transparent', borderWidth: on ? 0 : 2, borderColor: '#48484A' }}>
                  {on ? <Glyph name="check" size={16} stroke="#000000" width={3.2} /> : null}
                </View>
              </Pressable>
            );
          }}
        />
        <View style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 12, backgroundColor: color.nav, borderTopWidth: 1, borderTopColor: color.surface1, gap: 8 }}>
          {full ? <T v="muted">That is as many as one day can hold.</T> : null}
          <Button label={picked.length === 0 ? 'Pick exercises' : `Add ${picked.length} exercise${picked.length === 1 ? '' : 's'}`} disabled={picked.length === 0} onPress={() => onAdd(picked)} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
