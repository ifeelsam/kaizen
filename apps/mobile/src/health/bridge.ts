import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import type { Changes, HcRecord, HcWrite, HealthBridge, Permission, ReadType, WriteType } from './types';

interface Native {
  ownPackage(): string;
  status(): Promise<'available' | 'update-required' | 'unavailable'>;
  granted(): Promise<string[]>;
  requestPermissions(wanted: string[]): Promise<string[]>;
  getChangesToken(type: string): Promise<string>;
  getChanges(type: string, token: string): Promise<Changes>;
  readSince(type: string, sinceMs: number): Promise<HcRecord[]>;
  aggregateSteps(dates: string[]): Promise<Record<string, number>>;
  write(items: HcWrite[]): Promise<Record<string, string>>;
  deleteByClientIds(type: string, ids: string[]): Promise<void>;
}

/** The native health module: Health Connect on Android, Apple Health on iPhone (both have the same functions). Null where there is none, such as the web. */
export function createNativeBridge(): HealthBridge | null {
  const native = requireOptionalNativeModule<Native>(Platform.OS === 'ios' ? 'HealthKit' : 'HealthConnect');
  if (!native) return null;
  return {
    ownPackage: () => native.ownPackage(),
    status: () => native.status(),
    granted: async () => (await native.granted()) as Permission[],
    requestPermissions: async (wanted) => (await native.requestPermissions(wanted)) as Permission[],
    getChangesToken: (type: ReadType) => native.getChangesToken(type),
    getChanges: (type: ReadType, token) => native.getChanges(type, token),
    readSince: (type: ReadType, sinceMs) => native.readSince(type, sinceMs),
    aggregateSteps: (dates) => native.aggregateSteps(dates),
    write: (items) => native.write(items),
    deleteByClientIds: (type: WriteType, ids) => native.deleteByClientIds(type, ids),
  };
}
