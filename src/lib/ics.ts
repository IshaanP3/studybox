/** Reading .ics (iCalendar, RFC 5545) files: the U of I schedule export and the Canvas feed. */

export type IcsProperty = { name: string; params: Record<string, string>; value: string };

/** One VEVENT from a calendar file, with helpers to read its properties. */
export type IcsEvent = {
  get: (name: string) => IcsProperty | undefined;
  /** A text property with .ics escaping undone, or "" if it's missing. */
  text: (name: string) => string;
};

/** Zone names that mean plain UTC; Canvas writes its times as TZID=UTC. */
const UTC_ZONES = new Set(['UTC', 'GMT', 'ETC/UTC', 'Z']);

/** Long .ics lines are folded onto continuation lines that start with a space or tab. */
function unfoldLines(text: string): string[] {
  return text
    .replace(/\r\n|\r/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n');
}

function parseProperty(line: string): IcsProperty | null {
  const colon = line.indexOf(':');
  if (colon <= 0) {
    return null;
  }
  const [name, ...paramParts] = line.slice(0, colon).split(';');
  const params: Record<string, string> = {};
  for (const part of paramParts) {
    const [key, value = ''] = part.split('=');
    params[key.toUpperCase()] = value.replace(/^"|"$/g, '');
  }
  return { name: name.toUpperCase(), params, value: line.slice(colon + 1) };
}

export function unescapeText(value: string): string {
  return value.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1');
}

/** True when the text is a calendar file at all. */
export function isIcsCalendar(text: string): boolean {
  return /BEGIN:VCALENDAR/i.test(text);
}

/** Every VEVENT in a calendar file, in order. */
export function readIcsEvents(text: string): IcsEvent[] {
  const events: IcsEvent[] = [];
  let current: IcsProperty[] | null = null;
  for (const line of unfoldLines(text)) {
    const trimmed = line.trim().toUpperCase();
    if (trimmed === 'BEGIN:VEVENT') {
      current = [];
    } else if (trimmed === 'END:VEVENT' && current !== null) {
      const properties = current;
      const get = (name: string) => properties.find((property) => property.name === name);
      events.push({ get, text: (name) => unescapeText(get(name)?.value ?? '') });
      current = null;
    } else if (current !== null) {
      const property = parseProperty(line);
      if (property !== null) {
        current.push(property);
      }
    }
  }
  return events;
}

/**
 * Reads an .ics date or date-time. Times ending in "Z" or marked TZID=UTC are UTC; other times
 * are taken as the clock time written, since schedules are in the student's own time zone.
 * Date-only values (VALUE=DATE) are all-day and come back at midnight with `allDay` set.
 */
export function parseIcsDate(property: IcsProperty): { date: Date; allDay: boolean } | null {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(
    property.value.trim(),
  );
  if (match === null) {
    return null;
  }
  const [, year, month, day, hours, minutes, seconds, zulu] = match;
  if (hours === undefined) {
    return { date: new Date(+year, +month - 1, +day), allDay: true };
  }
  const parts = [+year, +month - 1, +day, +hours, +minutes, +seconds] as const;
  const utc = zulu === 'Z' || UTC_ZONES.has((property.params.TZID ?? '').toUpperCase());
  return { date: utc ? new Date(Date.UTC(...parts)) : new Date(...parts), allDay: false };
}

/** A timed date-time, or null for a missing or all-day value. */
export function parseIcsDateTime(property: IcsProperty | undefined): Date | null {
  const parsed = property === undefined ? null : parseIcsDate(property);
  return parsed === null || parsed.allDay ? null : parsed.date;
}
