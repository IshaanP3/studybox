/**
 * The semester's dates: when classes run, the days off, and single classes cancelled for one day.
 * Classes only meet inside the semester and not on a day off or a cancelled date; exams and your
 * saved-place routines (ids starting "visit-") aren't affected.
 */
import type { ClassMeeting } from '@/lib/schedule';

/** Dates are "2026-11-21", in the phone's own time zone. */
export type DayOff = { name: string; start: string; end: string };
export type Semester = {
  name: string;
  firstDay: string;
  lastClassDay: string;
  readingDay: string;
  finalsStart: string;
  finalsEnd: string;
  daysOff: DayOff[];
  /** One class on one date, cancelled from the timeline or the Classes calendar. */
  cancelled: { classId: string; date: string }[];
};

/** Fall 2026 at Illinois, from the Registrar's calendar (marked tentative). */
export const FALL_2026: Semester = {
  name: 'Fall 2026',
  firstDay: '2026-08-24',
  lastClassDay: '2026-12-09',
  readingDay: '2026-12-10',
  finalsStart: '2026-12-11',
  finalsEnd: '2026-12-17',
  daysOff: [
    { name: 'Labor Day', start: '2026-09-07', end: '2026-09-07' },
    { name: 'Fall Break', start: '2026-11-21', end: '2026-11-29' },
  ],
  cancelled: [],
};

export function dayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The local date a stored key like "2026-11-29" stands for, at midnight. */
export function dateFromKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function dayOffOn(date: Date, semester: Semester): DayOff | null {
  const key = dayKey(date);
  return semester.daysOff.find((off) => key >= off.start && key <= off.end) ?? null;
}

/** Whether regular classes meet at all that day: inside the semester and not a day off. */
export function classesMeetOn(date: Date, semester: Semester): boolean {
  const key = dayKey(date);
  return (
    key >= semester.firstDay && key <= semester.lastClassDay && dayOffOn(date, semester) === null
  );
}

export function isCancelled(classId: string, date: Date, semester: Semester): boolean {
  const key = dayKey(date);
  return semester.cancelled.some((c) => c.classId === classId && c.date === key);
}

/** What's wrong with edited semester dates, in words, or null when they make sense. */
export function semesterProblem(semester: Semester): string | null {
  const { firstDay, lastClassDay, readingDay, finalsStart, finalsEnd } = semester;
  if (lastClassDay < firstDay) {
    return 'The last class day has to come after the first day.';
  }
  if (readingDay < lastClassDay || finalsStart < readingDay) {
    return 'Reading day goes between the last class day and the start of finals.';
  }
  if (finalsEnd < finalsStart) {
    return 'Finals have to end after they start.';
  }
  const badDayOff = semester.daysOff.find((off) => off.end < off.start || off.name.trim() === '');
  if (badDayOff !== undefined) {
    return badDayOff.name.trim() === ''
      ? 'Give each day off a name, like "Fall Break".'
      : `${badDayOff.name} has to end on or after the day it starts.`;
  }
  return null;
}

/** Whether these are still the Registrar's dates (so the app can say they're tentative). */
export function isRegistrarCalendar(semester: Semester): boolean {
  const dates = (s: Semester) =>
    JSON.stringify([
      s.firstDay,
      s.lastClassDay,
      s.readingDay,
      s.finalsStart,
      s.finalsEnd,
      s.daysOff,
    ]);
  return dates(semester) === dates(FALL_2026);
}

/** The semester with one class cancelled on one date (cancelling it twice changes nothing). */
export function withCancelled(semester: Semester, classId: string, date: Date): Semester {
  if (isCancelled(classId, date, semester)) {
    return semester;
  }
  return { ...semester, cancelled: [...semester.cancelled, { classId, date: dayKey(date) }] };
}

/** Undo for a one-day cancel: the class meets on that date again. */
export function withoutCancelled(semester: Semester, classId: string, date: Date): Semester {
  const key = dayKey(date);
  return {
    ...semester,
    cancelled: semester.cancelled.filter((c) => !(c.classId === classId && c.date === key)),
  };
}

/** Whether this meeting happens on this date. With no semester, every week meets (as before). */
export function meetsOn(meeting: ClassMeeting, date: Date, semester?: Semester): boolean {
  if (semester === undefined || meeting.id.startsWith('visit-')) {
    return true;
  }
  return classesMeetOn(date, semester) && !isCancelled(meeting.id, date, semester);
}

const isDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** The check used when the semester is loaded (and restored from a backup). */
export function isSemester(value: unknown): value is Semester {
  if (typeof value !== 'object' || value === null) return false;
  const s = value as Record<string, unknown>;
  return (
    typeof s.name === 'string' &&
    ['firstDay', 'lastClassDay', 'readingDay', 'finalsStart', 'finalsEnd'].every((k) =>
      isDate(s[k]),
    ) &&
    Array.isArray(s.daysOff) &&
    s.daysOff.every(
      (d) =>
        typeof d === 'object' &&
        d !== null &&
        isDate((d as DayOff).start) &&
        isDate((d as DayOff).end),
    ) &&
    Array.isArray(s.cancelled)
  );
}
