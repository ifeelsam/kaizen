import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { appReturns } from '../health/appReturns';
import { HEALTH_NAME, HEALTH_OPTIONS } from '../health/options';
import { askPermissions } from '../health/permissions';
import { getHealthBridge, runHealthSync } from '../health/runtime';
import type { Permission } from '../health/types';
import { useAppState } from '../state';
import { C, Cta, Label, Pair, Sheet, SheetText, Small, SwitchCell, Toggle, Tx } from './ui';

const GROUPS: { title: string; rows: [Permission, string][] }[] = [
  { title: `Read from ${HEALTH_NAME}`, rows: [['read:steps', 'Steps'], ['read:weight', 'Weight'], ['read:exercise', 'Workouts']] },
  { title: `Save to ${HEALTH_NAME}`, rows: [['write:exercise', 'Workouts'], ['write:nutrition', 'Meals'], ['write:weight', 'Weigh-ins']] },
  { title: 'Additional access', rows: [['read:background', 'Background updates'], ['read:history', 'Older history']] },
];

/** Shown once over Today, right after onboarding. Later the same choices are in Settings. Nothing shows on a phone without a health store. */
export function HealthOffer({ onClose }: { onClose: () => void }) {
  const { app } = useAppState();
  const bridge = getHealthBridge();
  const [granted, setGranted] = useState<Permission[] | null>(null); // null until we know the health store is there
  const [wanted, setWanted] = useState<Permission[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      if (!bridge || (await bridge.status()) !== 'available') return onClose();
      setGranted(await bridge.granted());
    })().catch(onClose);
  }, [bridge]); // eslint-disable-line react-hooks/exhaustive-deps -- once

  if (!bridge || !granted) return null;

  const save = async () => {
    if (wanted.length === 0) return onClose();
    setBusy(true);
    setError(null);
    try {
      const now = await askPermissions(bridge, wanted, { onReturn: appReturns });
      setGranted(now);
      setWanted([]);
      if (now.length === 0) return setError(`Nothing was allowed. You can choose again here, or later in Settings.`);
      onClose();
      void runHealthSync(app);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not ask for permission.');
    } finally {
      setBusy(false);
    }
  };

  const offered = new Set(HEALTH_OPTIONS.map((o) => o.perm));
  const left = [...offered].filter((p) => !granted.includes(p));
  const all = left.every((p) => wanted.includes(p));
  return (
    <Sheet title={HEALTH_NAME} onClose={onClose} footer={<Cta label={busy ? 'Asking…' : 'Save preferences'} disabled={busy} onPress={() => void save()} style={{ marginTop: 20 }} />}>
      <SheetText>Choose what Kaizen can access. {Platform.OS === 'ios' ? 'Your iPhone' : 'Android'} asks you to confirm, and you can change it later in Settings.</SheetText>
      <SwitchCell icon="health" title="Allow all" sub="Everything below, both ways" on={all} onPress={() => setWanted(all ? [] : left)} style={{ backgroundColor: '#242427' }} />
      {GROUPS.map((g) => {
        const rows = g.rows.filter(([p]) => offered.has(p));
        return rows.length === 0 ? null : (
          <View key={g.title}>
            <Label title={g.title} top={18} />
            {rows.map(([p, name], i) => {
              const have = granted.includes(p);
              const on = have || wanted.includes(p);
              return (
                <Pair key={p} first={i === 0} accessibilityRole="switch" accessibilityState={{ checked: on, disabled: have }} accessibilityLabel={`${g.title}: ${name}`} onPress={() => { if (!have) setWanted((w) => (on ? w.filter((x) => x !== p) : [...w, p])); }}>
                  <Tx bold>{name}</Tx>
                  <Toggle on={on} />
                </Pair>
              );
            })}
          </View>
        );
      })}
      {error ? <Small color={C.error} style={{ marginTop: 12 }}>{error}</Small> : null}
    </Sheet>
  );
}
