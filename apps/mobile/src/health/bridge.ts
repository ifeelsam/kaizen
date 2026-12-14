import { requireOptionalNativeModule } from 'expo';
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

/** The Android Health Connect module, or null where it does not exist (iPhone, web). Apple Health comes in phase 4. */
export function createNativeBridge(): HealthBridge | null {
  const native = requireOptionalNativeModule<Native>('HealthConnect');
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
