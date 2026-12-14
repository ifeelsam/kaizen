import { PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold, useFonts } from '@expo-google-fonts/plus-jakarta-sans';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { getApp, type App } from '../db/open';
import { isOnboarded } from '../onboarding/save';
import { AppContext } from '../state';
import { color } from '../theme';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded] = useFonts({ PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold });
  const [ready, setReady] = useState<{ app: App; onboarded: boolean } | null>(null);
  useEffect(() => {
    getApp().then(async (app) => setReady({ app, onboarded: await isOnboarded(app.db) }));
  }, []);
  const show = loaded && ready !== null;
  useEffect(() => {
    if (show) SplashScreen.hideAsync();
  }, [show]);
  if (!show) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: color.bg }}>
    <SafeAreaProvider>
      <AppContext.Provider value={{ app: ready.app, onboarded: ready.onboarded, finishOnboarding: () => setReady({ ...ready, onboarded: true }) }}>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg } }}>
          <Stack.Protected guard={ready.onboarded}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="preview" />
            <Stack.Screen name="workout" />
            <Stack.Screen name="log" />
            <Stack.Screen name="custom-food" />
            <Stack.Screen name="weigh-in" />
            <Stack.Screen name="history" />
            <Stack.Screen name="done" options={{ gestureEnabled: false }} />
          </Stack.Protected>
          <Stack.Protected guard={!ready.onboarded}>
            <Stack.Screen name="onboarding" />
          </Stack.Protected>
        </Stack>
      </AppContext.Provider>
    </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
