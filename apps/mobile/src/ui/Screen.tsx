import { ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color, font } from '../theme';

export function Screen({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  const { top } = useSafeAreaInsets();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: color.bg }} contentContainerStyle={{ paddingTop: top + 12, paddingHorizontal: 20, paddingBottom: 32 }}>
      <Text style={{ color: color.text, fontFamily: font.extrabold, fontSize: 30, letterSpacing: -0.6 }}>{title}</Text>
      {subtitle ? <Text style={{ color: color.muted, fontFamily: font.regular, fontSize: 15, marginTop: 2 }}>{subtitle}</Text> : null}
      <View style={{ marginTop: 20 }}>{children}</View>
    </ScrollView>
  );
}
