import { guessAccuracy, hoursByCourse, howLongThingsTake, morningStats } from '@/lib/insights';
import type { MorningLog } from '@/lib/prep-time';
import type { TodoItem } from '@/lib/todos';

// Monday, October 26, 2026, noon.
const at = (day: number, hours = 12, minutes = 0, month = 9) =>
  new Date(2026, month, day, hours, minutes);
const now = at(26);
const iso = (date: Date) => date.toISOString();

function todo(title: string, extra: Partial<TodoItem>): TodoItem {
  return { id: title, title, dueAt: null, done: false, createdAt: iso(at(1)), ...extra };
}

const todos = [
  // Finished this week, logged with the chips.
  todo('MP3', {
    course: 'CS 124',
    done: true,
    minutesTaken: 150,
    guessMinutes: 180,
    dueAt: iso(at(23)),
  }),
  todo('HW 8', {
    course: 'MATH 241',
    done: true,
    minutesTaken: 90,
    guessMinutes: 90,
    dueAt: iso(at(24)),
  }),
  // Finished a month ago.
  todo('MP2', {
    course: 'CS 124',
    done: true,
    minutesTaken: 200,
    guessMinutes: 180,
    dueAt: iso(at(26, 12, 0, 8)),
  }),
  // In progress with the timer, last timed yesterday.
  todo('MP4', {
    course: 'CS 124',
    minutesWorked: 60,
    guessMinutes: 180,
    dueAt: iso(at(29)),
    workSessions: [{ start: iso(at(25, 14)), end: iso(at(25, 15)) }],
  }),
  // No course.
  todo('Club flyer', { done: true, minutesTaken: 30, dueAt: iso(at(25)) }),
];

describe('hoursByCourse', () => {
  it('adds up logged and timed work per course for the past 7 days', () => {
    expect(hoursByCourse(todos, 'week', now)).toEqual([
      { course: 'CS 124', minutes: 210 },
      { course: 'MATH 241', minutes: 90 },
      { course: 'Other', minutes: 30 },
    ]);
  });

  it('includes older work for all time', () => {
    expect(hoursByCourse(todos, 'all', now)[0]).toEqual({ course: 'CS 124', minutes: 410 });
  });
});

describe('howLongThingsTake', () => {
  it('averages finished work by kind and course, next to the guesses', () => {
    expect(howLongThingsTake(todos, 'all', now)).toEqual([
      { label: 'CS 124 MPs', kind: 'mp', count: 2, averageMinutes: 175, averageGuess: 180 },
      {
        label: 'MATH 241 homework',
        kind: 'homework',
        count: 1,
        averageMinutes: 90,
        averageGuess: 90,
      },
      { label: 'Task', kind: 'other', count: 1, averageMinutes: 30, averageGuess: 120 },
    ]);
  });
});

describe('guessAccuracy', () => {
  it('compares real times with the guesses for finished work', () => {
    // This week: 150 + 90 + 30 = 270 minutes against 180 + 90 + 120 = 390 guessed.
    const result = guessAccuracy(todos, 'week', now);
    expect(result?.count).toBe(3);
    expect(result?.ratio).toBeCloseTo(270 / 390);
    expect(guessAccuracy([], 'week', now)).toBeNull();
  });
});

describe('morningStats', () => {
  const morning = (day: number, prep: number, lateBy: number | null): MorningLog => {
    const wake = at(day, 7);
    const leave = new Date(wake.getTime() + prep * 60_000);
    return {
      date: `2026-10-${day}`,
      wakeAt: iso(wake),
      leaveAt: iso(leave),
      ...(lateBy === null
        ? {}
        : { plannedLeaveAt: iso(new Date(leave.getTime() - lateBy * 60_000)) }),
    };
  };

  it('finds the typical prep time and how late you leave against the plan', () => {
    const logs = [
      morning(21, 40, 4),
      morning(22, 35, -2),
      morning(23, 45, 0),
      morning(24, 38, null),
    ];
    expect(morningStats(logs, 'week', now)).toEqual({
      typicalPrep: { minutes: 39, mornings: 4 },
      lateness: { averageMinutes: 1, mornings: 3, onTime: 2 },
    });
  });

  it('has nothing to say before any mornings are logged', () => {
    expect(morningStats([], 'all', now)).toEqual({ typicalPrep: null, lateness: null });
  });
});
