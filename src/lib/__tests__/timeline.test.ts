import type { PlannedTodo } from '@/lib/homework-plan';
import type { ClassDay } from '@/lib/schedule';
import { buildTimeline, isPast } from '@/lib/timeline';
import type { TodoItem } from '@/lib/todos';

// Monday, October 26, 2026.
const at = (hours: number, minutes = 0, day = 26) => new Date(2026, 9, day, hours, minutes);

const monday: ClassDay = {
  date: at(0),
  classes: [
    {
      id: 'cs124',
      name: 'CS 124 Lecture',
      building: 'Foellinger Auditorium',
      days: [1],
      startMinutes: 600,
      endMinutes: 650,
    },
    {
      id: 'midterm',
      name: 'Midterm 2',
      building: 'Foellinger Auditorium',
      days: [1],
      startMinutes: 19 * 60,
      endMinutes: 21 * 60,
    },
  ],
};

function todo(id: string, extra: Partial<TodoItem> = {}): TodoItem {
  return {
    id,
    title: id,
    dueAt: at(23, 59).toISOString(),
    done: false,
    createdAt: at(0, 0, 20).toISOString(),
    course: 'CS 124',
    ...extra,
  };
}

const mp4 = todo('MP4', {
  studyBlocks: [{ start: at(14).toISOString(), end: at(16).toISOString() }],
});
const hw = todo('HW 9', { course: 'MATH 241' });
const todos = [
  mp4,
  hw,
  todo('Finished', { done: true }),
  todo('Midterm 2', { kind: 'exam', dueAt: at(19).toISOString() }),
];

const plan: PlannedTodo[] = [
  {
    todo: hw,
    estimate: { minutes: 150, kind: 'homework', basis: 'guess', samples: 0 },
    status: 'suggested',
    sessions: [
      { start: at(16, 30), end: at(18) },
      { start: at(10, 0, 27), end: at(11, 0, 27) },
    ],
    unplannedMinutes: 0,
    limitedByCap: false,
  },
];

const phoneEvents = [
  { title: 'Club meeting', start: at(17), end: at(18) },
  // The lecture and the added MP4 session are also on the phone's calendar.
  { title: 'CS 124 Lecture', start: at(10), end: at(10, 50) },
  { title: 'Work on MP4 (CS 124)', start: at(14), end: at(16) },
  { title: 'Tomorrow thing', start: at(9, 0, 27), end: at(10, 0, 27) },
];

const items = buildTimeline({
  classDay: monday,
  examIds: new Set(['midterm']),
  todos,
  plan,
  phoneEvents,
  trip: {
    wakeAt: at(8, 10),
    leaveAt: at(9, 29),
    className: 'CS 124 Lecture',
    detail: '26 min walk to Foellinger Auditorium',
  },
});

describe('buildTimeline', () => {
  it('puts the whole day in time order', () => {
    expect(items.map((item) => [item.kind, item.title])).toEqual([
      ['wake', 'Wake up'],
      ['leave', 'Leave for CS 124 Lecture'],
      ['class', 'CS 124 Lecture'],
      ['study', 'Work on MP4'],
      ['suggested', 'Work on HW 9'],
      ['event', 'Club meeting'],
      ['exam', 'Midterm 2 (exam)'],
      ['due', 'MP4 due'],
      ['due', 'HW 9 due'],
    ]);
  });

  it("shows a calendar copy of a class or an added session only once, and only this day's", () => {
    expect(items.filter((item) => item.kind === 'event').map((item) => item.title)).toEqual([
      'Club meeting',
    ]);
  });

  it('lets a suggested session add all of its to-do’s sessions', () => {
    const suggested = items.find((item) => item.kind === 'suggested');
    expect(suggested?.suggestion?.sessions).toHaveLength(2);
  });

  it('leaves out finished work and the exam as a deadline', () => {
    expect(items.some((item) => item.title.startsWith('Finished'))).toBe(false);
    expect(items.filter((item) => item.title.startsWith('Midterm 2'))).toHaveLength(1);
  });
});

describe('isPast', () => {
  it('counts a block as past once it ends, and a moment once it comes', () => {
    const lecture = items.find((item) => item.kind === 'class');
    const wake = items.find((item) => item.kind === 'wake');
    expect(lecture && [isPast(lecture, at(10, 30)), isPast(lecture, at(10, 50))]).toEqual([
      false,
      true,
    ]);
    expect(wake && isPast(wake, at(8, 10))).toBe(true);
  });
});
