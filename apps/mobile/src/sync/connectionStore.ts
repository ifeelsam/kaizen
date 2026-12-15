import * as SecureStore from 'expo-secure-store';
import type { Connection } from './http';

const KEY = 'server_connection';

const valid = (c: unknown): c is Connection =>
  !!c && typeof c === 'object' && ['url', 'token', 'userName', 'deviceId'].every((k) => typeof (c as Record<string, unknown>)[k] === 'string');

/** The server address and this device's token, kept in the system's secure storage (Android Keystore / iOS Keychain). */
export async function loadConnection(): Promise<Connection | null> {
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return valid(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export const saveConnection = (c: Connection) => SecureStore.setItemAsync(KEY, JSON.stringify(c));
export const clearConnection = () => SecureStore.deleteItemAsync(KEY);
