import { formatClockTime, relativeDayName } from '@/lib/format';
import { addDays, atMinutes, startOfDay } from '@/lib/schedule';

/**
 * Hours that repeat each week: the days they start on, and a start and end in minutes after
 * midnight. An end at or before the start runs past midnight (6 AM to 3 AM).
 */
export type WeeklyHours = { days: number[]; startMinutes: number; endMinutes: number };

/** Your residence hall's desk, package pickup, quiet hours, and notes, all typed in by you. */
export type HallInfo = {
  hallName: string;
  deskHours: WeeklyHours;
  deskPhone: string;
  pickupPlace: string;
  pickupPhone: string;
  pickupHours: WeeklyHours | null;
  quietHours: WeeklyHours | null;
  notes: string;
  /** When you marked a package as waiting, or null when there isn't one. */
  packageSince: string | null;
};

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

/** What we found: Wassaja's academic-year desk hours, and the SDRP Package Station. */
export const DEFAULT_HALL_INFO: HallInfo = {
  hallName: 'Wassaja Hall',
  deskHours: { days: EVERY_DAY, startMinutes: 6 * 60, endMinutes: 3 * 60 },
  deskPhone: '217-333-1651',
  pickupPlace: 'SDRP Package Station',
  pickupPhone: '217-300-0393',
  pickupHours: null,
  quietHours: null,
  notes: '',
  packageSince: null,
};

/** Package reminders stop after this many days. */
export const PACKAGE_REMINDER_DAYS = 7;
/** Marked waiting while pickup is open: a nudge this long after. */
const OPEN_NUDGE_MS = 60 * 60_000;

type Interval = { start: Date; end: Date };

/** Each time the hours open, from the day before `from` through `days` days after it. */
function intervals(hours: WeeklyHours, from: Date, days: number): Interval[] {
  const first = addDays(startOfDay(from), -1);
  return Array.from({ length: days + 2 }, (_, index) => addDays(first, index))
    .filter((day) => hours.days.includes(day.getDay()))
    .map((day) => ({
      start: atMinutes(day, hours.startMinutes),
      end:
        hours.endMinutes > hours.startMinutes
          ? atMinutes(day, hours.endMinutes)
          : atMinutes(addDays(day, 1), hours.endMinutes),
    }));
}

/** Open now and until when, or closed and when it next opens (null if never this week). */
export function hoursStatus(
  hours: WeeklyHours,
  now: Date,
): { open: true; until: Date } | { open: false; opensAt: Date | null } {
  const all = intervals(hours, now, 8);
  const current = all.find((interval) => interval.start <= now && now < interval.end);
  if (current !== undefined) {
    return { open: true, until: current.end };
  }
  return { open: false, opensAt: all.find((interval) => interval.start > now)?.start ?? null };
}

/** "3 AM" on the hour, "3:30 AM" otherwise, the way posted hours are written. */
export function hoursTime(time: Date): string {
  return formatClockTime(time).replace(':00 ', ' ');
}

/** "at 6 AM", "tomorrow at 10 AM", "Thursday at 10 AM". */
function when(time: Date, now: Date): string {
  const day = relativeDayName(time, now);
  const prefix = day === 'Today' ? '' : day === 'Tomorrow' ? 'tomorrow ' : `${day} `;
  return `${prefix}at ${hoursTime(time)}`;
}

/** "Front desk open until 3 AM", "Package pickup opens tomorrow at 10 AM". */
export function describeOpenHours(label: string, hours: WeeklyHours, now: Date): string {
  const status = hoursStatus(hours, now);
  if (status.open) {
    return `${label} open until ${hoursTime(status.until)}`;
  }
  return status.opensAt === null
    ? `${label} closed this week`
    : `${label} opens ${when(status.opensAt, now)}`;
}

/** "Quiet hours now, until 8 AM", or "Quiet hours start at 10 PM". */
export function describeQuietHours(hours: WeeklyHours, now: Date): string {
  const status = hoursStatus(hours, now);
  if (status.open) {
    return `Quiet hours now, until ${hoursTime(status.until)}`;
  }
  return status.opensAt === null
    ? 'No quiet hours this week'
    : `Quiet hours start ${when(status.opensAt, now)}`;
}

/**
 * When to remind you about a waiting package: each time pickup opens for a week after you
 * marked it, plus an hour after marking it if pickup was already open then (and still is).
 */
export function packageReminderTimes(
  hours: WeeklyHours,
  since: Date,
  now: Date,
): { at: Date; closesAt: Date }[] {
  const stopAt = addDays(since, PACKAGE_REMINDER_DAYS);
  const times: { at: Date; closesAt: Date }[] = [];
  for (const interval of intervals(hours, since, PACKAGE_REMINDER_DAYS)) {
    const nudge = new Date(since.getTime() + OPEN_NUDGE_MS);
    if (interval.start <= since && since < interval.end && nudge < interval.end) {
      times.push({ at: nudge, closesAt: interval.end });
    } else if (interval.start > since && interval.start < stopAt) {
      times.push({ at: interval.start, closesAt: interval.end });
    }
  }
  return times.filter((time) => time.at > now);
}

/** "tel:2173331651" for the phone's dialer. */
export function telLink(phone: string): string {
  return `tel:${phone.replace(/\D/g, '')}`;
}

export function phoneProblem(phone: string): string | null {
  return phone.replace(/\D/g, '').length === 10 ? null : 'Enter a 10-digit phone number.';
}

export function hoursProblem(hours: WeeklyHours): string | null {
  if (hours.days.length === 0) {
    return 'Pick at least one day.';
  }
  return hours.startMinutes === hours.endMinutes
    ? "The start and end can't be the same time."
    : null;
}

function isWeeklyHours(value: unknown): value is WeeklyHours {
  const hours = value as WeeklyHours | null;
  return (
    typeof hours === 'object' &&
    hours !== null &&
    Array.isArray(hours.days) &&
    typeof hours.startMinutes === 'number' &&
    typeof hours.endMinutes === 'number'
  );
}

export function isHallInfo(value: unknown): value is HallInfo {
  const info = value as HallInfo | null;
  return (
    typeof info === 'object' &&
    info !== null &&
    typeof info.hallName === 'string' &&
    isWeeklyHours(info.deskHours) &&
    typeof info.deskPhone === 'string' &&
    typeof info.pickupPlace === 'string' &&
    typeof info.pickupPhone === 'string' &&
    (info.pickupHours === null || isWeeklyHours(info.pickupHours)) &&
    (info.quietHours === null || isWeeklyHours(info.quietHours)) &&
    typeof info.notes === 'string' &&
    (info.packageSince === null || typeof info.packageSince === 'string')
  );
}
