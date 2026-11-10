import {
  type CanvasItem,
  isCanvasFeedUrl,
  mergeCanvasItems,
  parseCanvasFeed,
  splitCourse,
} from '@/lib/canvas';
import { groupTodos, type TodoItem } from '@/lib/todos';

// Friday, October 16, 2026, noon.
const now = new Date(2026, 9, 16, 12, 0);

/** Shaped like Canvas's real feed (see app/models/calendar_event.rb in canvas-lms). */
const feed = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:icalendar-ruby',
  'METHOD:PUBLISH',
  'BEGIN:VEVENT',
  'UID:event-assignment-111',
  'DTSTART;TZID=UTC:20261017T045900',
  'DTEND;TZID=UTC:20261017T045900',
  'SUMMARY:MP3: Hangman [CS 124 FA26]',
  'URL;VALUE=URI:https://canvas.illinois.edu/calendar?include_contexts=course_1&month=10&year=2026#assignment_111',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:event-assignment-222',
  'DTSTART;VALUE=DATE:20261020',
  'SUMMARY:Reading Response 4 [RHET 105 FA26]',
  'URL;VALUE=URI:https://canvas.illinois.edu/calendar#assignment_222',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:event-calendar-event-333',
  'DTSTART;TZID=UTC:20261021T000000',
  'DTEND;TZID=UTC:20261021T020000',
  'SUMMARY:Midterm 1 [CS 124 FA26]',
  'LOCATION:Foellinger Auditorium',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:event-calendar-event-444',
  'DTSTART;TZID=UTC:20261019T200000',
  'DTEND;TZID=UTC:20261019T210000',
  'SUMMARY:Office Hours [CS 124 FA26]',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:event-assignment-555',
  'DTSTART;TZID=UTC:20260901T045900',
  'SUMMARY:Long Gone [CS 124 FA26]',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:event-assignment-666',
  'DTSTART;TZID=UTC:20270501T045900',
  'SUMMARY:Final Project [CS 124 FA26]',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

describe('isCanvasFeedUrl', () => {
  it('accepts a Canvas calendar feed link and rejects anything else', () => {
    expect(isCanvasFeedUrl('https://canvas.illinois.edu/feeds/calendars/user_AbC123xyz.ics')).toBe(
      true,
    );
    expect(isCanvasFeedUrl('http://canvas.illinois.edu/feeds/calendars/user_AbC.ics')).toBe(false);
    expect(isCanvasFeedUrl('https://canvas.illinois.edu/calendar')).toBe(false);
    expect(isCanvasFeedUrl('not a link')).toBe(false);
  });
});

describe('splitCourse', () => {
  it('splits the course code off the title and drops the term', () => {
    expect(splitCourse('MP3: Hangman [CS 124 FA26]')).toEqual({
      title: 'MP3: Hangman',
      course: 'CS 124',
    });
    expect(splitCourse('Personal reminder')).toEqual({ title: 'Personal reminder', course: '' });
  });
});

describe('parseCanvasFeed', () => {
  const items = parseCanvasFeed(feed, now);

  it('reads Canvas UTC times correctly', () => {
    const mp3 = items.find((item) => item.uid === 'event-assignment-111');
    // 04:59 UTC on Oct 17 is 11:59 PM on Oct 16 in Champaign.
    expect(mp3?.date.toISOString()).toBe('2026-10-17T04:59:00.000Z');
    expect(mp3).toMatchObject({ kind: 'assignment', title: 'MP3: Hangman', course: 'CS 124' });
  });

  it('gives date-only assignments an 11:59 PM deadline that day', () => {
    const reading = items.find((item) => item.uid === 'event-assignment-222');
    expect([reading?.date.getDate(), reading?.date.getHours(), reading?.date.getMinutes()]).toEqual(
      [20, 23, 59],
    );
  });

  it('keeps course events, and leaves out work long past or far ahead', () => {
    expect(items.map((item) => item.uid)).toEqual([
      'event-assignment-111',
      'event-assignment-222',
      'event-calendar-event-333',
      'event-calendar-event-444',
    ]);
  });

  it('rejects something that is not a calendar', () => {
    expect(() => parseCanvasFeed('<html>Log in</html>', now)).toThrow("didn't return a Canvas");
  });
});

describe('mergeCanvasItems', () => {
  let nextId = 0;
  const newId = () => `new-${(nextId += 1)}`;
  const items = parseCanvasFeed(feed, now);

  it('adds assignments and exams, and skips other course events', () => {
    const result = mergeCanvasItems([], items, newId, now.toISOString());
    expect(result.todos.map((todo) => [todo.title, todo.kind, todo.course])).toEqual([
      ['MP3: Hangman', undefined, 'CS 124'],
      ['Reading Response 4', undefined, 'RHET 105'],
      ['Midterm 1', 'exam', 'CS 124'],
    ]);
    expect(result.todos[2].location).toBe('Foellinger Auditorium');
    expect([result.added, result.skipped]).toEqual([3, 1]);
  });

  it('updates on re-sync without copying, and keeps what was checked off', () => {
    const first = mergeCanvasItems([], items, newId, now.toISOString()).todos;
    const checked = first.map((todo) => ({ ...todo, done: todo.title === 'MP3: Hangman' }));
    const moved: CanvasItem[] = items.map((item) =>
      item.uid === 'event-assignment-111'
        ? { ...item, date: new Date('2026-10-18T04:59:00.000Z') }
        : item,
    );
    const second = mergeCanvasItems(checked, moved, newId, now.toISOString());
    expect(second.todos).toHaveLength(3);
    expect([second.added, second.updated]).toEqual([0, 1]);
    const mp3 = second.todos.find((todo) => todo.title === 'MP3: Hangman');
    expect([mp3?.done, mp3?.dueAt]).toEqual([true, '2026-10-18T04:59:00.000Z']);
  });

  it('keeps a deleted Canvas item hidden after the next sync', () => {
    const first = mergeCanvasItems([], items, newId, now.toISOString()).todos;
    const hidden = first.map((todo) => ({ ...todo, dismissed: todo.title === 'MP3: Hangman' }));
    const second = mergeCanvasItems(hidden, items, newId, now.toISOString()).todos;
    expect(second).toHaveLength(3);
    expect(second.find((todo) => todo.title === 'MP3: Hangman')?.dismissed).toBe(true);
    expect(
      groupTodos(second, now).flatMap((section) => section.items.map((item) => item.title)),
    ).not.toContain('MP3: Hangman');
  });

  it('links a to-do added by hand instead of adding a copy', () => {
    const typed: TodoItem = {
      id: 'mine',
      title: 'MP3: Hangman',
      dueAt: '2026-10-17T04:59:00.000Z',
      done: false,
      createdAt: now.toISOString(),
    };
    const result = mergeCanvasItems([typed], items.slice(0, 1), newId, now.toISOString());
    expect(result.todos).toHaveLength(1);
    expect(result.todos[0]).toMatchObject({ id: 'mine', canvasId: 'event-assignment-111' });
  });
});
