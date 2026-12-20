import * as DocumentPicker from 'expo-document-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Image, Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addPhoto, deletePhoto, progressPhotos } from '../progress/photos';
import { color } from '../theme';
import { Button } from '../ui/Button';
import { Glyph } from '../ui/Glyphs';
import { T } from '../ui/Text';

const day = (ms: number) => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const round = { width: 44, height: 44, borderRadius: 22, backgroundColor: color.surface1, alignItems: 'center', justifyContent: 'center' } as const;

/** Progress photos, newest first. Tap one to see it large or delete it. */
export default function Photos() {
  const insets = useSafeAreaInsets();
  const [photos, setPhotos] = useState(progressPhotos);
  const [open, setOpen] = useState<{ uri: string; takenAt: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const add = async () => {
    setError(null);
    try {
      const r = await DocumentPicker.getDocumentAsync({ type: 'image/*', copyToCacheDirectory: true });
      if (r.canceled) return;
      const a = r.assets[0]!;
      await addPhoto({ uri: a.uri, name: a.name, takenAt: a.lastModified || Date.now() });
      setPhotos(progressPhotos());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add the photo.');
    }
  };
  const remove = (uri: string) =>
    Alert.alert('Delete photo?', 'It is removed from Kaizen. The original in your gallery stays.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          deletePhoto(uri);
          setOpen(null);
          setPhotos(progressPhotos());
        },
      },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: insets.bottom + 24, gap: 16 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <T v="title" style={{ fontSize: 28 }}>Photos</T>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => router.back()} style={round}>
            <Glyph name="close" size={18} />
          </Pressable>
        </View>
        <T v="body">Same light, same pose, every few weeks. Photos stay on this phone: they do not sync, are not in your export, and go if you uninstall.</T>
        <Button label="Add photo" onPress={() => void add()} />
        {error ? <T v="muted" style={{ color: color.danger }}>{error}</T> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 14 }}>
          {photos.map((p) => (
            <Pressable key={p.uri} accessibilityRole="imagebutton" accessibilityLabel={`Photo from ${day(p.takenAt)}`} onPress={() => setOpen(p)} style={{ width: '48%', gap: 6 }}>
              <Image source={{ uri: p.uri }} resizeMethod="resize" style={{ width: '100%', aspectRatio: 3 / 4, borderRadius: 16, backgroundColor: color.surface1 }} />
              <T v="muted" style={{ fontSize: 13 }}>{day(p.takenAt)}</T>
            </Pressable>
          ))}
        </View>
      </ScrollView>
      <Modal visible={!!open} onRequestClose={() => setOpen(null)} animationType="fade">
        {open ? (
          <View style={{ flex: 1, backgroundColor: color.bg, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12, paddingHorizontal: 20, gap: 12 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <T v="strong">{day(open.takenAt)}</T>
              <Pressable accessibilityRole="button" accessibilityLabel="Close photo" onPress={() => setOpen(null)} style={round}>
                <Glyph name="close" size={18} />
              </Pressable>
            </View>
            <Image source={{ uri: open.uri }} resizeMode="contain" style={{ flex: 1 }} />
            <Button label="Delete" kind="danger" onPress={() => remove(open.uri)} />
          </View>
        ) : null}
      </Modal>
    </View>
  );
}
