import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SwapExercise } from '../exercise/swap';
import { color } from '../theme';
import { ExercisePicture } from './ExercisePicture';
import { Glyph } from './Glyphs';
import { T } from './Text';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A sheet of stand-ins for the exercise you are on, for when the machine is taken. */
export function SwapSheet({ current, candidates, onPick, onClose }: { current: string; candidates: SwapExercise[] | null; onPick: (id: string) => void; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={candidates !== null} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' }}>
        <Pressable onPress={() => undefined} style={{ maxHeight: '75%', backgroundColor: color.surface1, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 18, paddingBottom: insets.bottom + 12 }}>
          <View style={{ paddingHorizontal: 20, paddingBottom: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <T v="h2" style={{ fontSize: 20 }}>Use something else</T>
              <T v="muted" numberOfLines={1}>Instead of {current}. Only for this workout.</T>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: color.surface2, alignItems: 'center', justifyContent: 'center' }}>
              <Glyph name="close" size={16} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 8, gap: 8 }}>
            {candidates && candidates.length === 0 ? <T v="body" style={{ paddingHorizontal: 4 }}>Nothing in the library fits this one.</T> : null}
            {candidates?.map((c) => (
              <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={`Use ${c.name}`} onPress={() => onPick(c.id)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, borderRadius: 18, backgroundColor: color.surfaceDeep, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
                <ExercisePicture exerciseId={c.id} iconSize={22} style={{ width: 56, height: 56, borderRadius: 14 }} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T v="strong" style={{ fontSize: 15 }} numberOfLines={1}>{c.name}</T>
                  <T v="muted" numberOfLines={1}>{[c.equipment ? cap(c.equipment) : null, c.primary.map(cap).join(', ')].filter(Boolean).join(' · ')}</T>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
