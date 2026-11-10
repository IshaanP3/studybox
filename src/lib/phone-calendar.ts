// The new expo-calendar API is a stub inside Expo Go, so the app uses the legacy API.
import * as Calendar from 'expo-calendar/legacy';

import type { CalendarItem } from '@/lib/class-import';
import type { BusyTime } from '@/lib/homework-plan';
import { addDays } from '@/lib/schedule';

/** About a semester ahead: enough to see weekly classes repeat and to reach exam dates. */
const CALENDAR_SCAN_DAYS = 120;

export type PhoneCalendar = { id: string; title: string; color: string; account: string };

async function ensureCalendarAccess(): Promise<void> {
  const { granted } = await Calendar.requestCalendarPermissionsAsync();
  if (!granted) {
    throw new Error(
      'Calendar access is off. Turn it on for Expo Go in the iPhone Settings app, then try again.',
    );
  }
}

/** The phone's calendars that hold events, including Google ones added in iPhone Settings. */
export async function listPhoneCalendars(): Promise<PhoneCalendar[]> {
  await ensureCalendarAccess();
  const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  return calendars
    .map((calendar) => ({
      id: calendar.id,
      title: calendar.title,
      color: calendar.color,
      account: calendar.source.name,
    }))
    .sort((a, b) => a.account.localeCompare(b.account) || a.title.localeCompare(b.title));
}

/** Every timed event in one calendar over roughly the next semester. */
export async function itemsFromPhoneCalendar(calendarId: string): Promise<CalendarItem[]> {
  const now = new Date();
  const events = await Calendar.getEventsAsync([calendarId], now, addDays(now, CALENDAR_SCAN_DAYS));
  return events
    .filter((event) => !event.allDay)
    .map((event) => ({
      title: event.title,
      location: event.location ?? '',
      start: new Date(event.startDate),
      end: new Date(event.endDate),
      repeats: event.recurrenceRule !== null,
    }));
}

/** A timed event from one of the phone's calendars. */
export type PhoneEvent = BusyTime & { title: string };

/**
 * Every timed event on the phone's calendars from `from` to `until` that takes up your time.
 * All-day events and ones marked Free are left out, since they don't block homework time.
 */
export async function phoneEvents(from: Date, until: Date): Promise<PhoneEvent[]> {
  await ensureCalendarAccess();
  const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  if (calendars.length === 0) {
    return [];
  }
  const events = await Calendar.getEventsAsync(
    calendars.map((calendar) => calendar.id),
    from,
    until,
  );
  return events
    .filter((event) => !event.allDay && event.availability !== Calendar.Availability.FREE)
    .map((event) => ({
      title: event.title,
      start: new Date(event.startDate),
      end: new Date(event.endDate),
    }))
    .filter((event) => event.end > event.start);
}

/**
 * Adds an event to the calendar iPhone uses for new events (set in Settings → Calendar →
 * Default Calendar). Returns that calendar's name, so the app can say where it went, and the
 * new event's ID, so the app can move it later.
 */
export async function addEventToPhoneCalendar(event: {
  title: string;
  start: Date;
  end: Date;
  location: string;
}): Promise<{ calendarTitle: string; eventId: string }> {
  await ensureCalendarAccess();
  const calendar = await Calendar.getDefaultCalendarAsync();
  const eventId = await Calendar.createEventAsync(calendar.id, {
    title: event.title,
    startDate: event.start,
    endDate: event.end,
    location: event.location === '' ? undefined : event.location,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  return { calendarTitle: calendar.title, eventId };
}

/** Moves an event the app added to a new time. */
export async function moveCalendarEvent(eventId: string, start: Date, end: Date): Promise<void> {
  await ensureCalendarAccess();
  await Calendar.updateEventAsync(eventId, { startDate: start, endDate: end });
}

/** Deletes an event the app added. */
export async function deleteCalendarEvent(eventId: string): Promise<void> {
  await ensureCalendarAccess();
  await Calendar.deleteEventAsync(eventId);
}

/**
 * Finds the event the app added for a study session from before it remembered event IDs: the
 * same start, end, and title. Null if it was deleted or changed.
 */
export async function findCalendarEvent(
  title: string,
  start: Date,
  end: Date,
): Promise<string | null> {
  await ensureCalendarAccess();
  const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  const events = await Calendar.getEventsAsync(
    calendars.map((calendar) => calendar.id),
    start,
    end,
  );
  const match = events.find(
    (event) =>
      event.title === title &&
      new Date(event.startDate).getTime() === start.getTime() &&
      new Date(event.endDate).getTime() === end.getTime(),
  );
  return match?.id ?? null;
}
