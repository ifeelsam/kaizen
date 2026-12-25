import * as Notifications from 'expo-notifications';
import { AppState, Platform } from 'react-native';
import { addDays, resolveWeek, weekStartOf, localDate } from '@fitness/stats';
import type { Db } from '../db/types';
import { loadSettings } from '../settings/db';
import { loadWeek } from '../train/queries';
import { reminderTimes, restEndsAt, type ReminderSlot } from './reminders';
import type { Rest } from '../workout/db';

const REMINDER_PREFIX = 'reminder-';
const REST_ID = 'rest-end';

// While the app is open it already shows the rest and the workout; a notification then would only repeat it.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: AppState.currentState !== 'active', shouldShowList: AppState.currentState !== 'active', shouldPlaySound: false, shouldSetBadge: false }),
});

let channels: Promise<unknown> | null = null;
function ensureChannels() {
  if (Platform.OS !== 'android') return Promise.resolve();
  channels ??= Promise.all([
    Notifications.setNotificationChannelAsync('reminders', { name: 'Workout reminder', importance: Notifications.AndroidImportance.DEFAULT }),
    Notifications.deleteNotificationChannelAsync('rest'), // until 0.15
  ]);
  return channels;
}

/** Whether notifications are allowed. With `ask`, shows the system question if it has not been answered. */
export async function notificationsAllowed(ask = false): Promise<boolean> {
  let p = await Notifications.getPermissionsAsync();
  if (!p.granted && ask && p.canAskAgain) p = await Notifications.requestPermissionsAsync();
  return p.granted;
}

/** The training days of this week and next as the plan stands now (swapped days and rest days applied), and which are done. */
async function loadReminderPlan(db: Db, today: string) {
  const start = weekStartOf(today);
  const slots: (ReminderSlot & { name: string })[] = [];
  const doneDates: string[] = [];
  for (const ws of [start, addDays(start, 7)]) {
    const week = await loadWeek(db, ws);
    if (!week) continue;
    doneDates.push(...Object.keys(week.done));
    for (const s of resolveWeek(week.weekStart, week.days, week.overrides)) slots.push({ date: s.date, dayId: s.dayId, name: week.days.find((d) => d.id === s.dayId)?.name ?? 'Workout' });
  }
  return { slots, doneDates };
}

/**
 * Makes the phone's scheduled workout reminders match the plan: one on each coming training day at the chosen time, none when
 * reminders are off or notifications are not allowed. Safe to call any time; it replaces what it scheduled before.
 */
export async function syncWorkoutReminders(db: Db, now: number = Date.now()): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(scheduled.filter((n) => n.identifier.startsWith(REMINDER_PREFIX)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
  const settings = await loadSettings(db);
  if (!settings?.reminderTime || !(await notificationsAllowed())) return;
  await ensureChannels();
  const { slots, doneDates } = await loadReminderPlan(db, localDate(new Date(now)));
  for (const r of reminderTimes({ now, time: settings.reminderTime, slots, doneDates })) {
    const name = slots.find((s) => s.date === r.date)?.name ?? 'Workout';
    await Notifications.scheduleNotificationAsync({
      identifier: `${REMINDER_PREFIX}${r.date}`,
      content: { title: 'Time to train', body: name },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(r.at), channelId: 'reminders' },
    });
  }
}

/**
 * Alerts when a rest ends, for when the screen is off. The saved end time is the truth; this only mirrors it. iPhone only: on
 * Android the live workout buzzes by itself (LiveSurface.kt).
 */
export async function scheduleRestEnd(rest: Rest | null, now: number = Date.now()): Promise<void> {
  if (Platform.OS === 'android') return;
  await Notifications.cancelScheduledNotificationAsync(REST_ID).catch(() => undefined);
  const at = restEndsAt(rest, now);
  if (at === null || !(await notificationsAllowed())) return;
  await ensureChannels();
  await Notifications.scheduleNotificationAsync({
    identifier: REST_ID,
    content: { title: 'Rest is over', body: 'Ready for the next set.' },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at) },
  });
}

export const cancelRestEnd = () => scheduleRestEnd(null);

/** Every reminder and the rest alert, for when everything is deleted. */
export const cancelAllNotifications = () => Notifications.cancelAllScheduledNotificationsAsync();
