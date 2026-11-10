import { looksLikeExam } from '@/lib/class-import';
import { isIcsCalendar, parseIcsDate, readIcsEvents } from '@/lib/ics';
import { addDays } from '@/lib/schedule';
import { isSameTodo, type TodoItem } from '@/lib/todos';

/** Something from the Canvas calendar feed: an assignment, or a course calendar event. */
export type CanvasItem = {
  /** Canvas's own ID for it, like "event-assignment-123", so re-syncs update instead of copy. */
  uid: string;
  kind: 'assignment' | 'event';
  title: string;
  /** The course code, like "CS 124", or "" for personal events. */
  course: string;
  /** When it's due (assignments) or starts (events). */
  date: Date;
  endsAt: Date | null;
  location: string;
  url: string;
};

/** Recently overdue work stays visible for a week; anything further out than a semester waits. */
const PAST_DAYS = 7;
const AHEAD_DAYS = 120;
/** Canvas assignments with only a date are due by the end of that day. */
const END_OF_DAY = { hours: 23, minutes: 59 };

/** True for a Canvas calendar feed link, like https://canvas.illinois.edu/feeds/calendars/user_….ics */
export function isCanvasFeedUrl(text: string): boolean {
  try {
    const url = new URL(text.trim());
    return (
      url.protocol === 'https:' &&
      url.pathname.includes('/feeds/calendars/') &&
      url.pathname.endsWith('.ics')
    );
  } catch {
    return false;
  }
}

/**
 * Canvas adds the course code in brackets: "MP3: Hangman [CS 124 FA26]". This splits it off and
 * drops the term ("FA26"), leaving the title and "CS 124".
 */
export function splitCourse(summary: string): { title: string; course: string } {
  const match = /^(.*\S)\s*\[([^\]]+)\]\s*$/.exec(summary.trim());
  if (match === null) {
    return { title: summary.trim(), course: '' };
  }
  const course = match[2]
    .trim()
    .replace(/[\s_-]+(FA|SP|SU|WI)\d{2,4}$/i, '')
    .replace(/[\s_-]+(Fall|Spring|Summer|Winter)\s*\d{4}$/i, '')
    .trim();
  return { title: match[1].trim(), course };
}

/** Assignments and events from a Canvas feed, due or happening from a week ago to a semester out. */
export function parseCanvasFeed(text: string, now: Date): CanvasItem[] {
  if (!isIcsCalendar(text)) {
    throw new Error(
      "That link didn't return a Canvas calendar. Copy the Calendar Feed link again.",
    );
  }
  const earliest = addDays(now, -PAST_DAYS);
  const latest = addDays(now, AHEAD_DAYS);
  return readIcsEvents(text).flatMap((event) => {
    const start = event.get('DTSTART');
    const parsed = start === undefined ? null : parseIcsDate(start);
    if (parsed === null) {
      return [];
    }
    const uid = event.text('UID');
    const url = event.text('URL');
    const kind =
      uid.includes('assignment') || /#(sub_)?assignment_/.test(url) ? 'assignment' : 'event';
    const date = new Date(parsed.date);
    if (parsed.allDay && kind === 'assignment') {
      date.setHours(END_OF_DAY.hours, END_OF_DAY.minutes, 0, 0);
    }
    const end = event.get('DTEND');
    const endsAt = end === undefined ? null : (parseIcsDate(end)?.date ?? null);
    if (date < earliest || date > latest || (kind === 'event' && (endsAt ?? date) < now)) {
      return [];
    }
    const { title, course } = splitCourse(event.text('SUMMARY'));
    return [{ uid, kind, title, course, date, endsAt, location: event.text('LOCATION'), url }];
  });
}

export type CanvasMergeResult = {
  todos: TodoItem[];
  added: number;
  updated: number;
  skipped: number;
};

/**
 * Brings Canvas items into the to-do list. Assignments become to-dos; course events that look
 * like exams become exam to-dos (with their place, so the trip gets planned); other events are
 * skipped. Each item is matched by its Canvas ID, so a re-sync updates titles and due dates but
 * keeps what you checked off. A to-do you already added by hand with the same title and due time
 * is linked to Canvas rather than copied.
 */
export function mergeCanvasItems(
  todos: TodoItem[],
  items: CanvasItem[],
  newId: () => string,
  createdAt: string,
): CanvasMergeResult {
  const next = [...todos];
  let added = 0;
  let updated = 0;
  let skipped = 0;
  for (const item of items) {
    const isExam = item.kind === 'event' && looksLikeExam(item.title);
    if (item.kind === 'event' && !isExam) {
      skipped += 1;
      continue;
    }
    const fields: Partial<TodoItem> = {
      title: item.title,
      dueAt: item.date.toISOString(),
      source: 'canvas',
      canvasId: item.uid,
      course: item.course,
      url: item.url,
      ...(isExam
        ? { kind: 'exam', location: item.location, endsAt: item.endsAt?.toISOString() ?? null }
        : {}),
    };
    const index = next.findIndex(
      (todo) =>
        todo.canvasId === item.uid ||
        (todo.canvasId === undefined &&
          isSameTodo(todo, { title: item.title, dueAt: fields.dueAt ?? null })),
    );
    if (index >= 0) {
      const existing = next[index];
      const changed = existing.title !== item.title || existing.dueAt !== fields.dueAt;
      next[index] = { ...existing, ...fields };
      updated += changed ? 1 : 0;
    } else {
      next.push({ id: newId(), done: false, createdAt, ...fields } as TodoItem);
      added += 1;
    }
  }
  return { todos: next, added, updated, skipped };
}

/** Downloads the Canvas feed and reads its assignments and events. */
export async function fetchCanvasFeed(feedUrl: string, now: Date): Promise<CanvasItem[]> {
  let response: Response;
  try {
    response = await fetch(feedUrl.trim());
  } catch {
    throw new Error("Couldn't reach Canvas. Check your internet connection.");
  }
  if (!response.ok) {
    throw new Error(
      `Canvas didn't accept the link (status ${response.status}). Copy the Calendar Feed link again; it changes if you reset it.`,
    );
  }
  return parseCanvasFeed(await response.text(), now);
}
