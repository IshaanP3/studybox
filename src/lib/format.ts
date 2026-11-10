import { addDays, atMinutes, startOfDay, WEEKDAYS } from '@/lib/schedule';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function weekdayName(day: number): string {
  return WEEKDAYS.find((weekday) => weekday.day === day)?.long ?? '';
}

/** "9:05 AM". Formatted by hand so it looks the same on every device. */
export function formatClockTime(date: Date): string {
  const hours = date.getHours();
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hour12}:${minutes} ${hours < 12 ? 'AM' : 'PM'}`;
}

export function formatMinutesOfDay(minutes: number): string {
  return formatClockTime(atMinutes(new Date(), minutes));
}

/** "Today", "Tomorrow", or the weekday name for days further out. */
export function relativeDayName(date: Date, now: Date): string {
  const day = startOfDay(date).getTime();
  if (day === startOfDay(now).getTime()) {
    return 'Today';
  }
  if (day === startOfDay(addDays(now, 1)).getTime()) {
    return 'Tomorrow';
  }
  return weekdayName(date.getDay());
}

/** "Thursday, Oct 9" */
export function formatLongDate(date: Date): string {
  return `${weekdayName(date.getDay())}, ${MONTHS[date.getMonth()]} ${date.getDate()}`;
}

/** "M W F" from a list of days, in week order. */
export function formatDays(days: number[]): string {
  return WEEKDAYS.filter((weekday) => days.includes(weekday.day))
    .map((weekday) => weekday.short)
    .join(' ');
}

/** "Fri, Oct 9" */
export function formatShortDate(date: Date): string {
  return `${weekdayName(date.getDay()).slice(0, 3)}, ${MONTHS[date.getMonth()]} ${date.getDate()}`;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** "today at 7:00 PM", "tomorrow at 7:00 PM", or "in 4 days, Thu, Oct 29 at 7:00 PM". */
export function formatCountdown(date: Date, now: Date): string {
  const days = Math.round((startOfDay(date).getTime() - startOfDay(now).getTime()) / MS_PER_DAY);
  if (days <= 1) {
    return formatWhen(date, now);
  }
  return `in ${days} days, ${formatShortDate(date)} at ${formatClockTime(date)}`;
}

/** "45 min", "3 h", or "2 h 30 min". */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) {
    return `${rest} min`;
  }
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** A short label for a chart: "45m", "3h", or "2.5h" (rounded to the half hour). */
export function formatShortDuration(minutes: number): string {
  if (minutes < 60) {
    return `${minutes}m`;
  }
  return `${Math.round(minutes / 30) / 2}h`;
}

/** "2:00–4:00 PM", or "11:00 AM–1:00 PM" when it crosses noon. */
export function formatTimeRange(start: Date, end: Date): string {
  const [startTime, startHalf] = formatClockTime(start).split(' ');
  const endTime = formatClockTime(end);
  return endTime.endsWith(startHalf)
    ? `${startTime}–${endTime}`
    : `${formatClockTime(start)}–${endTime}`;
}

/** "Due today at 11:59 PM", "Due tomorrow at 9:00 AM", or "Due Mon, Oct 12 at 11:59 PM". */
export function formatDue(due: Date, now: Date): string {
  return `Due ${formatWhen(due, now)}`;
}

/** "today at 7:00 PM", "tomorrow at 9:00 AM", or "Mon, Oct 12 at 11:59 PM". */
export function formatWhen(date: Date, now: Date): string {
  const day = relativeDayName(date, now);
  const when = day === 'Today' || day === 'Tomorrow' ? day.toLowerCase() : formatShortDate(date);
  return `${when} at ${formatClockTime(date)}`;
}
