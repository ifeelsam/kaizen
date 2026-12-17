import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { saveScannedProduct } from '../food/barcode';
import { findFoodByBarcode } from '../food/db';
import { useAppState } from '../state';
import { lookupBarcode } from '../sync/barcode';
import { currentConnection } from '../sync/runtime';
import { SyncError } from '../sync/types';
import { color, font } from '../theme';
import { Button } from '../ui/Button';
import { Glyph } from '../ui/Glyphs';
import { KeyboardFrame } from '../ui/Keyboard';
import { T } from '../ui/Text';

type Phase = { kind: 'checking' } | { kind: 'scanning' } | { kind: 'looking'; code: string } | { kind: 'missing'; code: string; offline: boolean } | { kind: 'error'; message: string; code: string };

/**
 * Scan a packaged food. The camera reads the barcode, the server looks the product up (the phone never calls a third party)
 * and the food lands on the Log screen, ready to add. Needs a connected server; without one it says so and points to search.
 */
export default function Scan() {
  const { app } = useAppState();
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [phase, setPhase] = useState<Phase>({ kind: 'checking' });
  const [typed, setTyped] = useState('');
  const handling = useRef(false); // the camera reports the same code many times a second

  useEffect(() => {
    setPhase({ kind: 'scanning' });
  }, []);

  const onCode = async (code: string) => {
    if (handling.current) return;
    handling.current = true;
    setPhase({ kind: 'looking', code });
    try {
      // A pack you have scanned or typed in before is on this phone: no server, no signal needed.
      const mine = await findFoodByBarcode(app.db, code);
      if (mine) return router.dismissTo({ pathname: '/log', params: { addFoodId: mine.id } });
      const conn = await currentConnection();
      if (!conn) return setPhase({ kind: 'missing', code, offline: true });
      const r = await lookupBarcode(conn, code);
      if (!r.found) return setPhase({ kind: 'missing', code, offline: false });
      const id = await saveScannedProduct(app.db, app.store, r.product);
      router.dismissTo({ pathname: '/log', params: { addFoodId: id } });
    } catch (e) {
      setPhase({ kind: 'error', code, message: e instanceof SyncError || e instanceof Error ? e.message : 'Could not look that up. Try again.' });
    }
  };
  const again = () => {
    handling.current = false;
    setPhase({ kind: 'scanning' });
  };

  const close = (
    <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => router.back()} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(28,28,30,0.9)', alignItems: 'center', justifyContent: 'center' }}>
      <Glyph name="close" size={18} />
    </Pressable>
  );

  const panel = (title: string, text: string, actions: React.ReactNode) => (
    <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 24, gap: 14 }}>
      <T v="title" style={{ fontSize: 26 }}>{title}</T>
      <T v="body">{text}</T>
      <View style={{ gap: 10, marginTop: 6 }}>{actions}</View>
    </View>
  );

  let body: React.ReactNode;
  if (phase.kind === 'checking' || !permission) {
    body = <View style={{ flex: 1 }} />;
  } else if (!permission.granted) {
    body = panel('Allow the camera', 'The camera is only used to read a barcode. Nothing is recorded or saved.', (
      <>
        {permission.canAskAgain ? <Button label="Allow camera" onPress={() => void requestPermission()} /> : <Button label="Open phone settings" onPress={() => void Linking.openSettings()} />}
        <Button kind="secondary" label="Back to search" onPress={() => router.back()} />
      </>
    ));
  } else if (phase.kind === 'missing') {
    body = panel(
      phase.offline ? 'Not on this phone yet' : 'Not in the food database',
      phase.offline ? `Barcode ${phase.code} is not one you have saved. Connect a server in Settings to look it up, or type its label in once and it is on this phone from then on.` : `Barcode ${phase.code} is not there, or it lists no calories. Type its label in once and it is saved for next time.`,
      (
        <>
          <Button label="Enter it from the label" onPress={() => router.replace({ pathname: '/custom-food', params: { barcode: phase.code, label: '1' } })} />
          {phase.offline ? <Button kind="secondary" label="Open Settings" onPress={() => router.replace('/settings')} /> : null}
          <Button kind="secondary" label="Scan another" onPress={again} />
        </>
      ),
    );
  } else if (phase.kind === 'error') {
    body = panel('Could not look that up', phase.message, (
      <>
        <Button label="Try again" onPress={again} />
        <Button kind="secondary" label="Enter it from the label" onPress={() => router.replace({ pathname: '/custom-food', params: { barcode: phase.code, label: '1' } })} />
        <Button kind="secondary" label="Back to search" onPress={() => router.back()} />
      </>
    ));
  } else {
    body = (
      <View style={{ flex: 1 }}>
        <CameraView
          style={{ flex: 1 }}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a'] }}
          onBarcodeScanned={phase.kind === 'scanning' ? (r) => void onCode(r.data) : undefined}
        />
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: '78%', aspectRatio: 1.6, borderRadius: 24, borderWidth: 3, borderColor: phase.kind === 'looking' ? color.pink : color.lime }} />
          <T v="strong" style={{ marginTop: 18, textShadowColor: '#000', textShadowRadius: 6 }}>{phase.kind === 'looking' ? 'Looking it up…' : 'Point at a barcode'}</T>
        </View>
        <View style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 16, flexDirection: 'row', gap: 10, alignItems: 'center', padding: 8, borderRadius: 30, backgroundColor: 'rgba(20,20,22,0.92)' }}>
          <TextInput
            accessibilityLabel="Barcode number"
            value={typed}
            onChangeText={(v) => setTyped(v.replace(/\D/g, '').slice(0, 14))}
            placeholder="Or type the number"
            placeholderTextColor={color.muted}
            keyboardType="number-pad"
            style={{ flex: 1, height: 44, paddingHorizontal: 14, color: color.text, fontFamily: font.medium, fontSize: 16 }}
          />
          <Button label="Look up" disabled={phase.kind !== 'scanning' || typed.length < 8} onPress={() => void onCode(typed)} style={{ height: 44, paddingHorizontal: 18 }} />
        </View>
      </View>
    );
  }

  return (
    <KeyboardFrame>
      {body}
      <View style={{ position: 'absolute', top: insets.top + 12, left: 20 }}>{close}</View>
    </KeyboardFrame>
  );
}
