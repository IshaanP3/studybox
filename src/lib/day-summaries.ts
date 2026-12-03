/** The two daily summary notifications: the evening heads-up and the morning briefing. */
import { formatClockTime } from '@/lib/format';
import type { LeaveReminder } from '@/lib/leave-reminders';
import { dayKey } from '@/lib/prep-time';
import { addDays, atMinutes, startOfDay } from '@/lib/schedule';
import type { TodoItem } from '@/lib/todos';
import type { TripWeather } from '@/lib/weather';

/** The evening summary can be set from 6 PM to 11:30 PM, in half hours. */
export const EVENING_RANGE = { earliest: 18 * 60, latest: 23 * 60 + 30, step: 30 };
/** At most this many deadlines are named; the rest are counted. */
const MAX_NAMED = 3;

/** A day's first trip from home, worked out like the morning plan. */
export type FirstTrip = {
  className: string;
  startsAt: Date;
  /** Null when the trip couldn't be planned (no home address, or Google was unreachable). */
  wakeAt: Date | null;
  leaveAt: Date | null;
  weather: TripWeather | null;
};

/** The next evening summary time: today at `minutes` if that's still ahead, else tomorrow. */
export function nextEveningAt(now: Date, minutes: number): Date {
  const today = atMinutes(now, minutes);
  return today > now ? today : atMinutes(addDays(now, 1), minutes);
}

/** "HW 9, MP4, and Reading 5" or "HW 9, MP4, Reading 5, and 2 more". */
function nameList(names: string[]): string {
  const named = names.slice(0, MAX_NAMED);
  const more = names.length - named.length;
  const all = more > 0 ? [...named, `${more} more`] : named;
  return all.length <= 2 ? all.join(' and ') : `${all.slice(0, -1).join(', ')}, and ${all.at(-1)}`;
}

/** Unfinished exams and other work on one day, each soonest first. */
function dueOn(day: Date, todos: TodoItem[]): { exams: TodoItem[]; due: TodoItem[] } {
  const start = startOfDay(day);
  const end = addDays(start, 1);
  const open = todos
    .filter((todo) => {
      if (todo.done || todo.dismissed || todo.dueAt === null) {
        return false;
      }
      const date = new Date(todo.dueAt);
      return date >= start && date < end;
    })
    .sort((a, b) => (a.dueAt ?? '').localeCompare(b.dueAt ?? ''));
  return {
    exams: open.filter((todo) => todo.kind === 'exam'),
    due: open.filter((todo) => todo.kind !== 'exam'),
  };
}

/** "Exam: Midterm 2 at 7:00 PM." and "Due: HW 9 and MP4.", for whichever there are. */
function examAndDueLines(exams: TodoItem[], due: TodoItem[], dueLabel: string): string[] {
  const lines: string[] = [];
  if (exams.length > 0) {
    const names = exams.map(
      (exam) => `${exam.title} at ${formatClockTime(new Date(exam.dueAt ?? 0))}`,
    );
    lines.push(`${exams.length === 1 ? 'Exam' : 'Exams'}: ${nameList(names)}.`);
  }
  if (due.length > 0) {
    lines.push(`${dueLabel}: ${nameList(due.map((todo) => todo.title))}.`);
  }
  return lines;
}

/**
 * The evening heads-up for the day after `eveningAt`: the first class and when to wake up and
 * leave, exams, what's due, and the morning weather. Null when tomorrow has none of these.
 */
export function eveningHeadsUp({
  eveningAt,
  todos,
  trip,
}: {
  eveningAt: Date;
  todos: TodoItem[];
  /** Tomorrow's first trip, or null when there's no class tomorrow. */
  trip: FirstTrip | null;
}): LeaveReminder | null {
  const tomorrow = addDays(startOfDay(eveningAt), 1);
  const { exams, due } = dueOn(tomorrow, todos);
  const tomorrowTrip =
    trip !== null && startOfDay(trip.startsAt).getTime() === tomorrow.getTime() ? trip : null;
  if (tomorrowTrip === null && exams.length === 0 && due.length === 0) {
    return null;
  }

  const [firstExam] = exams;
  const title = tomorrowTrip
    ? `Tomorrow: ${tomorrowTrip.className} at ${formatClockTime(tomorrowTrip.startsAt)}`
    : firstExam !== undefined
      ? `Tomorrow: ${firstExam.title} at ${formatClockTime(new Date(firstExam.dueAt ?? 0))}`
      : 'Tomorrow';

  const parts: string[] = [];
  if (tomorrowTrip?.wakeAt && tomorrowTrip.leaveAt) {
    parts.push(
      `Wake up at ${formatClockTime(tomorrowTrip.wakeAt)} to leave by ${formatClockTime(tomorrowTrip.leaveAt)}.`,
    );
  }
  // An exam already in the title (as the first trip, or the first exam) isn't repeated.
  const otherExams = tomorrowTrip
    ? exams.filter((exam) => exam.title !== tomorrowTrip.className)
    : exams.slice(1);
  parts.push(...examAndDueLines(otherExams, due, 'Due'));
  if (tomorrowTrip?.weather) {
    parts.push(`${tomorrowTrip.weather.label}.`);
  }
  return {
    // Shares the "leave-" prefix so it's scheduled and cleared with the leave reminders.
    id: `leave-evening-${dayKey(tomorrow)}`,
    at: eveningAt,
    title,
    body: parts.join(' ') || 'Nothing else planned.',
  };
}

/**
 * The morning briefing at your wake-up time: when to leave for the first class, exams, what's
 * due that day, and the weather. Null when the trip has no wake-up time to send it at.
 */
export function morningBriefing({
  todos,
  trip,
  favorites = [],
}: {
  todos: TodoItem[];
  trip: FirstTrip;
  /** Starred dishes on today's menus: "Chicken tenders at Ikenberry for dinner". */
  favorites?: string[];
}): LeaveReminder | null {
  if (trip.wakeAt === null || trip.leaveAt === null) {
    return null;
  }
  const day = startOfDay(trip.startsAt);
  const { exams, due } = dueOn(day, todos);
  const parts = [
    `${trip.className} starts at ${formatClockTime(trip.startsAt)}.`,
    ...examAndDueLines(
      exams.filter((exam) => exam.title !== trip.className),
      due,
      'Due today',
    ),
  ];
  if (trip.weather !== null) {
    parts.push(`${trip.weather.label}.`);
  }
  if (favorites.length > 0) {
    parts.push(`Favorites: ${favorites.join(', ')}.`);
  }
  return {
    // Shares the "leave-" prefix so it's scheduled and cleared with the leave reminders.
    id: `leave-morning-${dayKey(day)}`,
    at: trip.wakeAt,
    title: `Good morning: leave by ${formatClockTime(trip.leaveAt)} for ${trip.className}`,
    body: parts.join(' '),
  };
}

/** The bedtime reminder comes this long before the bedtime it names. */
export const BEDTIME_LEAD_MINUTES = 30;
/** The sleep goals offered in Settings, in minutes: 7, 8, or 9 hours. */
export const SLEEP_GOALS = [7 * 60, 8 * 60, 9 * 60] as const;
const MS_PER_MINUTE = 60_000;

/**
 * "Bed by 11:45 PM" the night before a class or exam: your sleep goal before tomorrow's wake-up,
 * sent half an hour earlier. Real hours of sleep, so a daylight-saving night still gets 8. Null
 * when there's no wake-up planned (a day off, or no class) or the time has passed.
 */
export function bedtimeReminder({
  trip,
  sleepMinutes,
  now,
}: {
  trip: FirstTrip | null;
  sleepMinutes: number;
  now: Date;
}): LeaveReminder | null {
  if (trip === null || trip.wakeAt === null) {
    return null;
  }
  const bedAt = new Date(trip.wakeAt.getTime() - sleepMinutes * MS_PER_MINUTE);
  const at = new Date(bedAt.getTime() - BEDTIME_LEAD_MINUTES * MS_PER_MINUTE);
  if (at <= now) {
    return null;
  }
  const hours = sleepMinutes / 60;
  return {
    // Shares the "leave-" prefix so it's scheduled and cleared with the leave reminders.
    id: `leave-bedtime-${dayKey(trip.wakeAt)}`,
    at,
    title: `Bed by ${formatClockTime(bedAt)}`,
    body: `${Number.isInteger(hours) ? hours : hours.toFixed(1)} hours of sleep before your ${formatClockTime(trip.wakeAt)} wake-up for ${trip.className}.`,
  };
}

/** iOS keeps at most 64 scheduled notifications; laundry, packages, and the timer need room too. */
export const MAX_REMINDERS = 50;

/** The soonest reminders, at most `MAX_REMINDERS`, so none of the app's alerts get dropped. */
export function capReminders(reminders: LeaveReminder[]): LeaveReminder[] {
  return [...reminders].sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, MAX_REMINDERS);
}
