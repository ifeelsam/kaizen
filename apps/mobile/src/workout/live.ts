import { requireOptionalNativeModule } from 'expo';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Alert, AppState, Image, Platform } from 'react-native';
import type { App } from '../db/open';
import { photosFor } from '../exercise/photos';
import { cachedPicture } from '../exercise/useExercisePicture';
import { scheduleHealthSync } from '../health/runtime';
import { syncWorkoutReminders } from '../notifications/schedule';
import { useAppState } from '../state';
import { scheduleServerSync } from '../sync/runtime';
import { loadSession } from './db';
import { refreshActiveWorkout, useActiveWorkout } from './useActive';

/** The live workout as the native side works it out (LiveWorkout.kt), the same for the notification, the lock screen and the island. */
export interface Live {
  phase: 'LIFTING' | 'RESTING' | 'READY' | 'WRAP' | 'FINISHED';
  buttons: string;
  sessionId: string;
  setId: string | null;
  exerciseId: string | null;
  title: string;
  detail: string;
  lime: boolean;
  setNumber: number;
  setCount: number;
  setsDoneHere: number;
  weight: string;
  unit: string;
  reps: number;
  bodyweight: boolean;
  compact: string;
  restEndsAt: number;
  restTotalMs: number;
  minutes: number;
}

export type Press = 'LESS' | 'MORE' | 'GO';
export type Access = 'liveUpdates' | 'exactAlarms';

interface Native {
  requestPermission(): void;
  refresh(): Promise<Live | null>;
  live(): Promise<Live | null>;
  press(button: Press, buttons: string, setId: string | null): Promise<Live | null>;
  setPhotos(photos: Record<string, string>): void;
  cutout(): { x: number; y: number; width: number; screen: number } | null;
  access(): Record<Access, boolean>;
  openAccess(which: Access): void;
  addListener(event: 'change', fn: (e: { live: Live | null }) => void): { remove(): void };
}

/** Android only: iPhones have the Live Activity (ongoing.ts). */
export const liveNative = Platform.OS === 'android' ? requireOptionalNativeModule<Native>('WorkoutNotification') : null;

let live: Live | null = null;
const listeners = new Set<() => void>();
function setLive(next: Live | null) {
  if (JSON.stringify(next) === JSON.stringify(live)) return;
  live = next;
  listeners.forEach((l) => l());
}
export const useLive = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => live,
  );

export const pressLive = (button: Press, on: Live) => liveNative?.press(button, on.buttons, on.setId).then(setLive).catch(() => undefined);

/** A photo for every exercise of the workout, in a form native code can open with the app closed. */
async function sendPhotos(app: App, sessionId: string) {
  const photos: Record<string, string> = {};
  for (const { exerciseId } of (await loadSession(app.db, sessionId)).exercises) {
    const own = photosFor(exerciseId)[0];
    const uri = own !== undefined ? Image.resolveAssetSource(own)?.uri : await cachedPicture(app.db, exerciseId);
    if (uri) photos[exerciseId] = uri;
  }
  liveNative?.setPhotos(photos);
}

const QUESTIONS: { which: Access; title: string; text: string }[] = [
  { which: 'liveUpdates', title: 'Workout in the status bar', text: 'Turn on Live Updates for Kaizen to see your rest countdown in the status bar and log sets from the top of the lock screen.' },
  { which: 'exactAlarms', title: 'Rest buzz on the second', text: 'Allow alarms and reminders for Kaizen, so the buzz at the end of a rest is on time even when Android has closed the app.' },
];

let askedIn: string | null = null;
/** One question a workout at most, and each of them only once ever. Both stay in Settings. */
async function askOnce(app: App, sessionId: string) {
  if (!liveNative || askedIn === sessionId) return;
  askedIn = sessionId;
  liveNative.requestPermission();
  const access = liveNative.access();
  for (const q of QUESTIONS) {
    if (access[q.which]) continue;
    const key = `asked_${q.which}`;
    if ((await app.db.all('SELECT value FROM local_state WHERE key = ?', [key])).length > 0) continue;
    await app.db.run("INSERT INTO local_state (key, value) VALUES (?, 'true')", [key]);
    Alert.alert(q.title, q.text, [
      { text: 'Not now', style: 'cancel' },
      { text: 'Open settings', onPress: () => liveNative?.openAccess(q.which) },
    ]);
    return;
  }
}

/** Keeps the native side in step with the app: it redraws when the workout changes here, and the app catches up when it changes there. */
export function useLiveWorkout() {
  const { app, units } = useAppState();
  const { active } = useActiveWorkout();
  const s = active?.snapshot;
  const key = s ? JSON.stringify([s.id, s.name, s.currentExerciseId, s.setNumber, s.setCount, s.setsDone, s.setsTotal, s.next, s.rest?.endAt, units]) : '';
  const last = useRef<string | undefined>(undefined);

  const refresh = () => void liveNative?.refresh().then(setLive).catch(() => undefined);
  useEffect(() => {
    if (last.current !== key) refresh();
    last.current = key;
    if (s) void askOnce(app, s.id).catch(() => undefined);
  }, [key, app]); // eslint-disable-line react-hooks/exhaustive-deps -- `key` stands for `s`

  // The swap sheet can change the exercises, so this follows the number of them and the current one, not only the workout.
  const exercises = s ? `${s.id}:${s.exerciseCount}:${s.currentExerciseId}` : '';
  useEffect(() => {
    if (liveNative && s) void sendPhotos(app, s.id).then(refresh).catch(() => undefined);
  }, [exercises, app]); // eslint-disable-line react-hooks/exhaustive-deps -- `exercises` stands for `s`

  useEffect(() => {
    if (!liveNative) return;
    const change = liveNative.addListener('change', (e) => {
      setLive(e.live);
      void refreshActiveWorkout();
      scheduleServerSync(app); // the buttons queue their writes for the server like any other save
      if (e.live?.phase === 'FINISHED') {
        scheduleHealthSync(app);
        void syncWorkoutReminders(app.db).catch(() => undefined);
      }
    });
    const front = AppState.addEventListener('change', refresh);
    return () => {
      change.remove();
      front.remove();
    };
  }, [app]);

  // A finished workout stays for a minute, then leaves by itself: nothing in the database changes to say so.
  const l = useLive();
  useEffect(() => {
    if (l?.phase !== 'FINISHED') return;
    const id = setTimeout(refresh, 61_000);
    return () => clearTimeout(id);
  }, [l?.phase]);
}
