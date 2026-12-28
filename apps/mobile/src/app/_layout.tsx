import { DMSans_400Regular, DMSans_700Bold } from '@expo-google-fonts/dm-sans';
import { PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold, useFonts } from '@expo-google-fonts/plus-jakarta-sans';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { startBackgroundSync } from '../background/task';
import { getApp, type App } from '../db/open';
import { runHealthSync } from '../health/runtime';
import { HealthOffer } from '../onboarding/HealthOffer';
import { isOnboarded } from '../onboarding/save';
import { loadSettings } from '../settings/db';
import { startServerSync } from '../sync/runtime';
import { useSyncStatus } from '../sync/useSync';
import type { Units } from '../units/convert';
import { AppContext } from '../state';
import { color } from '../theme';
import { LiveIsland } from '../ui/LiveIsland';

SplashScreen.preventAutoHideAsync();

// A page opened from the workout notification with the app closed still has the tabs under it to go back to.
export const unstable_settings = { initialRouteName: '(tabs)' };

export default function RootLayout() {
  const [loaded] = useFonts({ DMSans_400Regular, DMSans_700Bold, PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold });
  const [offerHealth, setOfferHealth] = useState(false);
  const [ready, setReady] = useState<{ app: App; onboarded: boolean; units: Units } | null>(null);
  useEffect(() => {
    getApp().then(async (app) => setReady({ app, onboarded: await isOnboarded(app.db), units: (await loadSettings(app.db))?.units ?? 'metric' }));
  }, []);
  // Health Connect: sync when the app opens and each time it comes back to the front.
  useEffect(() => {
    if (!ready) return;
    void runHealthSync(ready.app);
    void startBackgroundSync(); // the same syncs, now and then, with the app closed
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void runHealthSync(ready.app));
    return () => sub.remove();
  }, [ready?.app]); // eslint-disable-line react-hooks/exhaustive-deps -- once per opened database
  const catchingUp = useSyncStatus().catchingUp !== null;
  useEffect(() => {
    if (ready && !catchingUp) void runHealthSync(ready.app); // it waits while an account's history is on its way
  }, [catchingUp]); // eslint-disable-line react-hooks/exhaustive-deps -- only when that ends
  // The server: sync when the app opens, comes back to the front, and every 15 minutes (does nothing until one is connected).
  useEffect(() => {
    if (!ready) return;
    return startServerSync(ready.app);
  }, [ready?.app]); // eslint-disable-line react-hooks/exhaustive-deps -- once per opened database
  const show = loaded && ready !== null;
  useEffect(() => {
    if (show) SplashScreen.hideAsync();
  }, [show]);
  if (!show) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: color.bg }}>
    <SafeAreaProvider>
      <AppContext.Provider value={{ app: ready.app, onboarded: ready.onboarded, units: ready.units, setUnits: (units) => setReady((r) => r && { ...r, units }), finishOnboarding: () => { setReady((r) => r && { ...r, onboarded: true }); setOfferHealth(true); }, startOver: () => setReady((r) => r && { ...r, onboarded: false, units: 'metric' }) }}>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg } }}>
          <Stack.Protected guard={ready.onboarded}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="preview" />
            {/* A see-through sheet, so the app shows behind the workout while it is dragged down. */}
            <Stack.Screen name="workout" options={{ presentation: 'transparentModal', animation: 'slide_from_bottom', contentStyle: { backgroundColor: 'transparent' } }} />
            <Stack.Screen name="exercise" />
            <Stack.Screen name="log" />
            <Stack.Screen name="custom-food" />
            <Stack.Screen name="scan" />
            <Stack.Screen name="recipe" />
            <Stack.Screen name="weigh-in" />
            <Stack.Screen name="measure" />
            <Stack.Screen name="photos" />
            <Stack.Screen name="history" />
            <Stack.Screen name="settings" />
            {/* No swipe back: a sync in progress must not be left half seen. */}
            <Stack.Screen name="server" options={{ gestureEnabled: false }} />
            <Stack.Screen name="programs" />
            {/* No swipe back: it would skip the question about unsaved changes. */}
            <Stack.Screen name="program" options={{ gestureEnabled: false }} />
            <Stack.Screen name="done" options={{ gestureEnabled: false }} />
          </Stack.Protected>
          <Stack.Protected guard={!ready.onboarded}>
            <Stack.Screen name="onboarding" />
          </Stack.Protected>
        </Stack>
        {ready.onboarded ? <LiveIsland /> : null}
        {ready.onboarded && offerHealth ? <HealthOffer onClose={() => setOfferHealth(false)} /> : null}
      </AppContext.Provider>
    </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
