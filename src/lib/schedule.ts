import { meetsOn, type Semester } from '@/lib/semester';
import type { FoundPlace } from '@/lib/google-places';

export type ClassMeeting = {
  id: string;
  name: string;
  building: string;
  /** Days the class meets, numbered like Date.getDay(): 0 = Sunday ... 6 = Saturday. */
  days: number[];
  /** Start and end times, in minutes after midnight. */
  startMinutes: number;
  endMinutes: number;
};

export type TravelMode = 'walk' | 'bus';

export type PlannerSettings = {
  homeAddress: string;
  /** Where Google found the home address, confirmed on the Settings screen; null until then. */
  homePlace: FoundPlace | null;
  /** How long it takes to get ready, from waking up to walking out the door. */
  prepMinutes: number;
  /** Extra time to arrive early, for a slow walk or finding a seat. */
  bufferMinutes: number;
  /** How Ishaan gets to class; the wake-up time follows this choice. */
  travelMode: TravelMode;
  /** The private Canvas Calendar Feed link, or "" until it's added in Settings. */
  canvasFeedUrl: string;
  /** Whether to send "leave in 10 min" and "leave now" notifications before each trip. */
  leaveReminders: boolean;
  /** Whether to send a summary of tomorrow each evening. */
  eveningHeadsUp: boolean;
  /** When the evening summary comes, in minutes after midnight (9 PM by default). */
  eveningMinutes: number;
  /** Whether to send a summary of the day at your wake-up time on class mornings. */
  morningBriefing: boolean;
  /** Whether to send "Bed by …" the night before a class or exam, for the sleep goal below. */
  bedtimeReminder: boolean;
  /** How long you want to sleep before a wake-up, in minutes (8 hours by default). */
  sleepMinutes: number;
  /** The setup checklist on the Day tab was hidden. */
  setupHidden: boolean;
  /** Connecting Canvas was skipped in the setup checklist. */
  canvasSkipped: boolean;
};

export const DEFAULT_SETTINGS: PlannerSettings = {
  homeAddress: '',
  homePlace: null,
  prepMinutes: 45,
  bufferMinutes: 5,
  travelMode: 'walk',
  canvasFeedUrl: '',
  leaveReminders: true,
  eveningHeadsUp: true,
  eveningMinutes: 21 * 60,
  morningBriefing: true,
  bedtimeReminder: true,
  sleepMinutes: 8 * 60,
  setupHidden: false,
  canvasSkipped: false,
};

/** Days in the order a student reads a week, with short labels for buttons. */
export const WEEKDAYS = [
  { day: 1, short: 'M', long: 'Monday' },
  { day: 2, short: 'T', long: 'Tuesday' },
  { day: 3, short: 'W', long: 'Wednesday' },
  { day: 4, short: 'Th', long: 'Thursday' },
  { day: 5, short: 'F', long: 'Friday' },
  { day: 6, short: 'Sa', long: 'Saturday' },
  { day: 0, short: 'Su', long: 'Sunday' },
] as const;

export type ClassDay = {
  /** Midnight at the start of the day. */
  date: Date;
  /** That day's classes, earliest first. */
  classes: ClassMeeting[];
};

export type MorningPlan = {
  wakeAt: Date;
  leaveAt: Date;
  classStartsAt: Date;
};

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_DAY = 24 * 60;

export function startOfDay(date: Date): Date {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
}

export function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

/** The moment `minutes` after midnight on the given day. */
export function atMinutes(day: Date, minutes: number): Date {
  const result = startOfDay(day);
  result.setMinutes(minutes);
  return result;
}

export function isValidMinutesOfDay(minutes: number): boolean {
  return Number.isInteger(minutes) && minutes >= 0 && minutes < MINUTES_PER_DAY;
}

/** A one-time thing to travel to, like an exam, planned for the same way as a class. */
export type DatedEvent = { id: string; name: string; building: string; start: Date; end: Date };

/** A dated event shown as a one-day "class", so the morning plan treats both the same way. */
function asMeeting(event: DatedEvent): ClassMeeting {
  return {
    id: event.id,
    name: event.name,
    building: event.building,
    days: [event.start.getDay()],
    startMinutes: event.start.getHours() * 60 + event.start.getMinutes(),
    endMinutes: event.end.getHours() * 60 + event.end.getMinutes(),
  };
}

/**
 * The day to plan for: today if the first class (or exam) hasn't started yet, otherwise the
 * next day with one. Looks one full week ahead so a once-a-week class is always found.
 */
export function findNextClassDay(
  classes: ClassMeeting[],
  now: Date,
  events: DatedEvent[] = [],
  semester?: Semester,
): ClassDay | null {
  const today = startOfDay(now);
  // A week finds any weekly class; with semester dates, a break can be longer (Fall Break is 9 days).
  const lookAhead = semester === undefined ? 7 : 21;
  for (let offset = 0; offset <= lookAhead; offset++) {
    const classDay = classDayOn(addDays(today, offset), classes, events, semester);
    if (classDay.classes.length === 0) {
      continue;
    }
    const firstClassStart = atMinutes(classDay.date, classDay.classes[0].startMinutes);
    if (offset === 0 && firstClassStart <= now) {
      continue;
    }
    return classDay;
  }
  return null;
}

/** Everything on one chosen day: classes that meet that weekday plus exams on that date. */
export function classDayOn(
  day: Date,
  classes: ClassMeeting[],
  events: DatedEvent[] = [],
  semester?: Semester,
): ClassDay {
  const date = startOfDay(day);
  const eventsThatDay = events
    .filter((event) => startOfDay(event.start).getTime() === date.getTime())
    .map(asMeeting);
  // A saved-place routine (the gym) that clashes with an exam that day is skipped: the exam wins.
  const clashesWithExam = (meeting: ClassMeeting) =>
    meeting.id.startsWith('visit-') &&
    eventsThatDay.some(
      (exam) => meeting.startMinutes < exam.endMinutes && exam.startMinutes < meeting.endMinutes,
    );
  return {
    date,
    classes: [
      ...classes.filter(
        (meeting) =>
          meeting.days.includes(date.getDay()) &&
          meetsOn(meeting, date, semester) &&
          !clashesWithExam(meeting),
      ),
      ...eventsThatDay,
    ].sort((a, b) => a.startMinutes - b.startMinutes),
  };
}

export type ClassInputErrors = Partial<Record<'name' | 'building' | 'days' | 'time', string>>;

/** What's wrong with a class before it's saved; an empty object means it's fine. */
export function validateClassInput(input: Omit<ClassMeeting, 'id'>): ClassInputErrors {
  const errors: ClassInputErrors = {};
  if (input.name.trim() === '') {
    errors.name = 'Give the class a name, like "CS 124".';
  }
  if (input.building.trim() === '') {
    errors.building = 'Add the building, like "Siebel Center", so the app can find your walk.';
  }
  if (input.days.length === 0) {
    errors.days = 'Pick at least one day.';
  }
  if (
    !isValidMinutesOfDay(input.startMinutes) ||
    !isValidMinutesOfDay(input.endMinutes) ||
    input.endMinutes <= input.startMinutes
  ) {
    errors.time = 'The class has to end after it starts.';
  }
  return errors;
}

export type SettingsInput = { homeAddress: string; prepMinutes: string; bufferMinutes: string };
export type SettingsInputErrors = Partial<Record<keyof SettingsInput, string>>;

function parseMinutes(text: string, max: number): number | null {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const minutes = Number(trimmed);
  return minutes <= max ? minutes : null;
}

/** Turns what was typed on the Settings screen into settings, or explains what to fix. */
export function parseSettingsInput(input: SettingsInput):
  | {
      settings: Omit<
        PlannerSettings,
        | 'travelMode'
        | 'homePlace'
        | 'canvasFeedUrl'
        | 'leaveReminders'
        | 'eveningHeadsUp'
        | 'eveningMinutes'
        | 'morningBriefing'
        | 'setupHidden'
        | 'canvasSkipped'
        | 'bedtimeReminder'
        | 'sleepMinutes'
      >;
    }
  | { errors: SettingsInputErrors } {
  const errors: SettingsInputErrors = {};
  const homeAddress = input.homeAddress.trim();
  const prepMinutes = parseMinutes(input.prepMinutes, 240);
  const bufferMinutes = parseMinutes(input.bufferMinutes, 60);
  if (homeAddress === '') {
    errors.homeAddress = 'Add the address you leave from, like "1010 W Green St, Urbana, IL".';
  }
  if (prepMinutes === null) {
    errors.prepMinutes = 'Enter a whole number of minutes from 0 to 240.';
  }
  if (bufferMinutes === null) {
    errors.bufferMinutes = 'Enter a whole number of minutes from 0 to 60.';
  }
  if (homeAddress === '' || prepMinutes === null || bufferMinutes === null) {
    return { errors };
  }
  return { settings: { homeAddress, prepMinutes, bufferMinutes } };
}

/** When to be at class: its start time minus the minutes you want to arrive early. */
export function arriveByTime(classStartsAt: Date, bufferMinutes: number): Date {
  return new Date(classStartsAt.getTime() - bufferMinutes * MS_PER_MINUTE);
}

/** Walking: leave early enough to walk there and still arrive early by the buffer. */
export function walkingLeaveTime(
  classStartsAt: Date,
  walkMinutes: number,
  bufferMinutes: number,
): Date {
  return new Date(
    arriveByTime(classStartsAt, bufferMinutes).getTime() - walkMinutes * MS_PER_MINUTE,
  );
}

/** By bus: leave early enough to walk to the stop before the bus departs. */
export function busLeaveTime(busDepartsAt: Date, walkToStopMinutes: number): Date {
  return new Date(busDepartsAt.getTime() - walkToStopMinutes * MS_PER_MINUTE);
}

/** Works back from when you have to leave to when you have to wake up. */
export function planMorning(leaveAt: Date, classStartsAt: Date, prepMinutes: number): MorningPlan {
  const wakeAt = new Date(leaveAt.getTime() - prepMinutes * MS_PER_MINUTE);
  return { wakeAt, leaveAt, classStartsAt };
}

/** What the Day tab should help with right now. */
export type UpcomingTrip =
  | { kind: 'none' }
  /** Getting up and out to the first class of `classDay`, from home. */
  | { kind: 'morning'; classDay: ClassDay; doneForToday: boolean }
  /** Between classes today: getting from wherever you are to `nextClass`. */
  | { kind: 'next-class'; classDay: ClassDay; nextClass: ClassMeeting };

/**
 * Before today's first class starts, it's the morning plan. Once it has started, it's the next
 * class still to come today. After the last one, it's the morning plan for the next class day.
 */
export function chooseTrip(
  classes: ClassMeeting[],
  now: Date,
  events: DatedEvent[] = [],
  semester?: Semester,
): UpcomingTrip {
  const today = classDayOn(now, classes, events, semester);
  const startsAt = (meeting: ClassMeeting) => atMinutes(today.date, meeting.startMinutes);
  if (today.classes.length > 0 && startsAt(today.classes[0]) > now) {
    return { kind: 'morning', classDay: today, doneForToday: false };
  }
  const nextClass = today.classes.find((meeting) => startsAt(meeting) > now);
  if (nextClass !== undefined) {
    return { kind: 'next-class', classDay: today, nextClass };
  }
  const nextDay = findNextClassDay(classes, now, events, semester);
  return nextDay === null
    ? { kind: 'none' }
    : { kind: 'morning', classDay: nextDay, doneForToday: today.classes.length > 0 };
}
