import * as Notifications from 'expo-notifications';

import {
  HEADS_UP_MINUTES,
  headsUpAt,
  type LaundryTimer,
  MACHINE_NAMES,
  type Machine,
} from '@/lib/laundry';
import { hoursTime } from '@/lib/hall-info';
import type { LeaveReminder } from '@/lib/leave-reminders';

const LEAVE_PREFIX = 'leave-';

/** What this run of the app last scheduled, so Settings can show what's coming. */
let lastScheduled: LeaveReminder[] = [];

// Show reminders as banners even while the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export type NotificationAccess = 'granted' | 'denied' | 'undetermined';

export async function notificationAccess(): Promise<NotificationAccess> {
  const { status } = await Notifications.getPermissionsAsync();
  return status;
}

/** Asks iOS for permission the first time; afterwards it only reports the answer. */
export async function requestNotificationAccess(): Promise<NotificationAccess> {
  const current = await Notifications.getPermissionsAsync();
  if (current.status !== 'undetermined') {
    return current.status;
  }
  const { status } = await Notifications.requestPermissionsAsync();
  return status;
}

/** Removes every leave reminder the app scheduled. */
export async function cancelLeaveReminders(): Promise<void> {
  lastScheduled = [];
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((request) => request.identifier.startsWith(LEAVE_PREFIX))
      .map((request) => Notifications.cancelScheduledNotificationAsync(request.identifier)),
  );
}

/** Replaces the scheduled leave reminders with these. */
export async function replaceLeaveReminders(reminders: LeaveReminder[]): Promise<void> {
  await cancelLeaveReminders();
  for (const reminder of reminders) {
    await Notifications.scheduleNotificationAsync({
      identifier: reminder.id,
      content: { title: reminder.title, body: reminder.body, sound: true },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: reminder.at },
    });
  }
  lastScheduled = [...reminders].sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** The soonest reminder still to come from the last schedule, or null if none. */
export function nextLeaveReminder(now: Date): LeaveReminder | null {
  return lastScheduled.find((reminder) => reminder.at > now) ?? null;
}

const TIMER_NUDGE_ID = 'study-timer-up';

/** A nudge when a planned study session's time is up. Replaces any earlier one. */
export async function scheduleTimerNudge(title: string, at: Date): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(TIMER_NUDGE_ID).catch(() => undefined);
  if (at <= new Date() || (await requestNotificationAccess()) !== 'granted') {
    return;
  }
  await Notifications.scheduleNotificationAsync({
    identifier: TIMER_NUDGE_ID,
    content: {
      title: `Planned time for ${title} is up`,
      body: 'Keep going if you’re on a roll, or open the app and tap Stop.',
      sound: true,
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
  });
}

export async function cancelTimerNudge(): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(TIMER_NUDGE_ID);
}

/** Each machine's two reminders have their own IDs, so they never touch the leave reminders. */
const laundryIds = (machine: Machine) => [`laundry-${machine}-soon`, `laundry-${machine}-done`];

export async function cancelLaundryReminders(machine: Machine): Promise<void> {
  await Promise.all(
    laundryIds(machine).map((id) =>
      Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined),
    ),
  );
}

/** "Washer done in 5 min" and "Washer is done", replacing that machine's earlier ones. */
export async function scheduleLaundryReminders(timer: LaundryTimer): Promise<void> {
  await cancelLaundryReminders(timer.machine);
  if ((await notificationAccess()) !== 'granted') {
    return;
  }
  const name = MACHINE_NAMES[timer.machine];
  const [soonId, doneId] = laundryIds(timer.machine);
  const now = new Date();
  const soonAt = headsUpAt(timer);
  const doneAt = new Date(timer.endsAt);
  if (soonAt !== null && soonAt > now) {
    await Notifications.scheduleNotificationAsync({
      identifier: soonId,
      content: { title: `${name} done in ${HEADS_UP_MINUTES} min`, sound: true },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: soonAt },
    });
  }
  if (doneAt > now) {
    await Notifications.scheduleNotificationAsync({
      identifier: doneId,
      content: { title: `${name} is done`, body: 'Move your clothes.', sound: true },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: doneAt },
    });
  }
}

/** Room for a week of package reminders, each with its own ID. */
const PACKAGE_IDS = Array.from({ length: 10 }, (_, index) => `package-${index}`);

export async function cancelPackageReminders(): Promise<void> {
  await Promise.all(
    PACKAGE_IDS.map((id) =>
      Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined),
    ),
  );
}

/** "Your package is waiting at SDRP Package Station, open until 5 PM", at each time given. */
export async function schedulePackageReminders(
  place: string,
  times: { at: Date; closesAt: Date }[],
): Promise<void> {
  await cancelPackageReminders();
  if ((await notificationAccess()) !== 'granted') {
    return;
  }
  await Promise.all(
    times.slice(0, PACKAGE_IDS.length).map((time, index) =>
      Notifications.scheduleNotificationAsync({
        identifier: PACKAGE_IDS[index],
        content: {
          title: 'Your package is waiting',
          body: `Pick it up at ${place}, open until ${hoursTime(time.closesAt)}.`,
          sound: true,
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: time.at },
      }),
    ),
  );
}
