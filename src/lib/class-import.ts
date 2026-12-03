import { isIcsCalendar, parseIcsDateTime, readIcsEvents } from '@/lib/ics';
import { addDays, atMinutes, type ClassMeeting, startOfDay } from '@/lib/schedule';
import type { TodoItem } from '@/lib/todos';

/** One timed event from a calendar or an .ics file. */
export type CalendarItem = {
  title: string;
  location: string;
  start: Date;
  end: Date;
  /** Weekdays from a weekly repeat rule; when absent, the start date's weekday is used. */
  weekdays?: number[];
  repeats: boolean;
};

/** Calendar events with the same title, place, and times, combined across days. */
export type EventGroup = {
  title: string;
  building: string;
  /** Weekdays it happens on, Sunday = 0. */
  days: number[];
  startMinutes: number;
  endMinutes: number;
  /** True when the source says it repeats (an RRULE, or a repeating calendar event). */
  repeats: boolean;
  /** How many separate events were combined. */
  occurrences: number;
  /** The next time it happens; for a one-time event, its date. */
  nextStart: Date;
  nextEnd: Date;
};

export type EventCategory = 'class' | 'exam' | 'assignment' | 'other';

/** A group after sorting: what kind of thing it is, and a clean name to save it under. */
export type ImportedEvent = EventGroup & { category: EventCategory; name: string };

const ICS_WEEKDAYS: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
const MS_PER_MINUTE = 60_000;

function minutesOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

/**
 * Turns a room-and-building location into a building Google Maps can find:
 * "1404 Siebel Center for Comp Sci" and "Siebel Center for Comp Sci 1404" both become
 * "Siebel Center for Comp Sci". The U of I schedule writes locations as
 * "Campus: Urbana-Champaign Building: Campus Instructional Facility Room: 1025"; only the
 * building part is kept, since Google matches the whole string to the wrong place.
 */
export function buildingFromLocation(location: string): string {
  const labeledBuilding = /\bBuilding:\s*(.*?)\s*(?:\bRoom:.*)?$/i.exec(location);
  return (labeledBuilding?.[1] ?? location)
    .trim()
    .replace(/^(room|rm\.?)\s+/i, '')
    .replace(/^[A-Z]?\d+[A-Z]?\s+/i, '')
    .replace(/\s+(room|rm\.?)?\s*[A-Z]?\d+[A-Z]?$/i, '')
    .trim();
}

/** The next time a weekly event on these days at this time starts, from `now` on. */
function nextWeeklyStart(days: number[], startMinutes: number, now: Date): Date | null {
  for (let offset = 0; offset <= 7; offset++) {
    const day = addDays(startOfDay(now), offset);
    const start = atMinutes(day, startMinutes);
    if (days.includes(day.getDay()) && start > now) {
      return start;
    }
  }
  return null;
}

/**
 * Combines events with the same title, place, and times on different days into one group,
 * so a lecture on Monday, Wednesday, and Friday becomes one class. One-time events that are
 * already over are left out; one-time events still ahead (like exams) are kept.
 */
export function groupCalendarItems(items: CalendarItem[], now: Date): EventGroup[] {
  const groups = new Map<string, EventGroup & { upcoming: Date[] }>();
  for (const item of items) {
    const title = item.title.trim();
    const building = buildingFromLocation(item.location);
    const startMinutes = minutesOfDay(item.start);
    const endMinutes = minutesOfDay(item.end);
    if (title === '' || endMinutes <= startMinutes) {
      continue;
    }
    const key = JSON.stringify([
      title.toLowerCase(),
      building.toLowerCase(),
      startMinutes,
      endMinutes,
    ]);
    const group = groups.get(key) ?? {
      title,
      building,
      days: [],
      startMinutes,
      endMinutes,
      repeats: false,
      occurrences: 0,
      nextStart: item.start,
      nextEnd: item.end,
      upcoming: [],
    };
    for (const day of item.weekdays ?? [item.start.getDay()]) {
      if (!group.days.includes(day)) {
        group.days.push(day);
      }
    }
    group.repeats ||= item.repeats;
    group.occurrences += 1;
    if (item.end > now) {
      group.upcoming.push(item.start);
    }
    groups.set(key, group);
  }

  const result: EventGroup[] = [];
  for (const { upcoming, ...group } of groups.values()) {
    const weekly = group.repeats || group.occurrences > 1;
    const soonest = [...upcoming].sort((a, b) => a.getTime() - b.getTime())[0];
    // A repeating event's first date may be months ago; work out its next real occurrence.
    const nextStart = weekly
      ? (nextWeeklyStart(group.days, group.startMinutes, now) ?? soonest)
      : soonest;
    if (nextStart === undefined) {
      continue; // Already over.
    }
    const lengthMs = (group.endMinutes - group.startMinutes) * MS_PER_MINUTE;
    result.push({
      ...group,
      days: [...group.days].sort((a, b) => a - b),
      nextStart,
      nextEnd: new Date(nextStart.getTime() + lengthMs),
    });
  }
  return result.sort((a, b) => a.startMinutes - b.startMinutes || a.title.localeCompare(b.title));
}

// Keyword rules used when the AI isn't available. "MT" is how many syllabi write "midterm".
const EXAM_WORDS = /\b(mt\d?|midterm|exam|final|quiz|test)\b/i;
const ASSIGNMENT_WORDS =
  /\b(due|hw\s?\d*|homework|assignment|mp\s?\d+|essay|paper|problem set|pset|project|lab report)\b/i;
const WORK_SESSION_WORDS =
  /\b(work( on)?|study|studying|review|reminder|office hours?|todo|to-do)\b/i;

// Titles with an exam word that aren't exams: "Final project presentation", "Exam review session".
const NOT_EXAM_WORDS =
  /\b(projects?|presentations?|review|paper|essay|report|draft|proposal|portfolio|study group|office hours?|grades?)\b/i;

/** True for titles like "CS 124 MT 1", "MATH 241 Quiz 3", or "Final Exam", but not "Final project". */
export function looksLikeExam(title: string): boolean {
  return EXAM_WORDS.test(title) && !NOT_EXAM_WORDS.test(title);
}

/** How long an exam with no end time lasts: a final 3 hours, a quiz 1, anything else 2. */
export function defaultExamMinutes(title: string): number {
  if (/\bfinal\b/i.test(title)) return 180;
  if (/\bquiz\b/i.test(title)) return 60;
  return 120;
}

/** Sorts one group with keyword rules: repeating with a room is a class, and so on. */
export function categorizeWithRules(group: EventGroup): EventCategory {
  const weekly = group.repeats || group.occurrences > 1;
  if (looksLikeExam(group.title) && !weekly) {
    return 'exam';
  }
  if (ASSIGNMENT_WORDS.test(group.title)) {
    return weekly ? 'other' : 'assignment';
  }
  if (WORK_SESSION_WORDS.test(group.title)) {
    return 'other';
  }
  return weekly && group.building !== '' ? 'class' : 'other';
}

export function sortWithRules(groups: EventGroup[]): ImportedEvent[] {
  return groups.map((group) => ({
    ...group,
    category: categorizeWithRules(group),
    name: group.title,
  }));
}

/** The parts of an imported class that get saved. */
export function toClassMeeting(event: ImportedEvent): Omit<ClassMeeting, 'id'> {
  const { name, building, days, startMinutes, endMinutes } = event;
  return { name, building, days, startMinutes, endMinutes };
}

type MeetingTimes = Pick<
  ClassMeeting,
  'name' | 'building' | 'days' | 'startMinutes' | 'endMinutes'
>;

/**
 * True when two classes are really the same one. Nobody attends two classes at once, so the
 * same days and exact same times count as one class even when the name and building text
 * differ (an old import's "CS 124 AL1 - Intro to Computer Science I" at "Siebel Center for
 * Comp Sci" and Gemini's "CS 124 Lecture" at "Siebel Center"). The same name at the same
 * start time on the same days also counts, in case only the end time was edited.
 */
export function isSameClass(a: MeetingTimes, b: MeetingTimes): boolean {
  const sameDays = a.days.length === b.days.length && a.days.every((day) => b.days.includes(day));
  if (!sameDays || a.startMinutes !== b.startMinutes) {
    return false;
  }
  const sameName = a.name.trim().toLowerCase() === b.name.trim().toLowerCase();
  return sameName || a.endMinutes === b.endMinutes;
}

/** Keeps the first of each set of duplicate classes, in their original order. */
export function removeDuplicateClasses<T extends MeetingTimes>(classes: T[]): T[] {
  return classes.filter(
    (meeting, index) => !classes.slice(0, index).some((earlier) => isSameClass(earlier, meeting)),
  );
}

/** True when an imported class matches one that's already saved. */
export function isClassAlreadyAdded(event: ImportedEvent, classes: ClassMeeting[]): boolean {
  return classes.some((meeting) => isSameClass(meeting, event));
}

/** True when a to-do with the same name and due time is already saved. */
export function isTodoAlreadyAdded(event: ImportedEvent, todos: TodoItem[]): boolean {
  return todos.some(
    (todo) =>
      todo.title.toLowerCase() === event.name.toLowerCase() &&
      todo.dueAt !== null &&
      new Date(todo.dueAt).getTime() === event.nextStart.getTime(),
  );
}

// ---- Classes from an .ics schedule file ----

function parseRepeatRule(value: string): { weekdays?: number[]; until?: Date; weekly: boolean } {
  const rule = Object.fromEntries(
    value.split(';').map((part) => {
      const [key, ruleValue = ''] = part.split('=');
      return [key.toUpperCase(), ruleValue];
    }),
  );
  const weekdays = rule.BYDAY?.split(',')
    .map((day) => ICS_WEEKDAYS[day.replace(/^[+-]?\d+/, '').toUpperCase()])
    .filter((day) => day !== undefined);
  const until = rule.UNTIL
    ? parseIcsDateTime({ name: 'UNTIL', params: {}, value: rule.UNTIL })
    : null;
  return {
    weekdays: weekdays?.length ? weekdays : undefined,
    until: until ?? undefined,
    weekly: rule.FREQ === 'WEEKLY',
  };
}

/** Every timed event in an .ics file. Repeating events that already ended are skipped. */
export function parseIcsEvents(text: string, now: Date): CalendarItem[] {
  return readIcsEvents(text).flatMap((event) => {
    const start = parseIcsDateTime(event.get('DTSTART'));
    const end = parseIcsDateTime(event.get('DTEND'));
    const repeatValue = event.get('RRULE')?.value;
    const rule = repeatValue === undefined ? null : parseRepeatRule(repeatValue);
    const ended = rule?.until !== undefined && rule.until < now;
    if (start === null || end === null || ended) {
      return [];
    }
    return [
      {
        title: event.text('SUMMARY'),
        location: event.text('LOCATION'),
        start,
        end,
        weekdays: rule?.weekly ? rule.weekdays : undefined,
        repeats: rule !== null,
      },
    ];
  });
}

/** Every timed event in an .ics file, after checking it really is a calendar file. */
export function calendarItemsFromIcs(text: string, now: Date): CalendarItem[] {
  if (!isIcsCalendar(text)) {
    throw new Error("That file isn't a calendar (.ics) file.");
  }
  return parseIcsEvents(text, now);
}
