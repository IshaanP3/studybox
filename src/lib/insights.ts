import { KIND_NAMES, startingGuess, type WorkKind, workKindOf } from '@/lib/estimates';
import { type MorningLog, prepMinutesOf } from '@/lib/prep-time';
import { addDays } from '@/lib/schedule';
import type { TodoItem } from '@/lib/todos';

export type InsightRange = 'week' | 'all';

/** Leaving within this many minutes of the plan counts as on time. */
const ON_TIME_MINUTES = 1;
const MS_PER_MINUTE = 60_000;

/** The start of the range: 7 days ago for "week", the beginning of time for "all". */
function rangeStart(range: InsightRange, now: Date): Date {
  return range === 'week' ? addDays(now, -7) : new Date(0);
}

/** When the work on a to-do happened: the last timer session, else its due date. */
function workedAt(todo: TodoItem): Date {
  const lastSession = todo.workSessions?.at(-1);
  return new Date(lastSession?.end ?? todo.dueAt ?? todo.createdAt);
}

/** Time spent on a to-do: what you logged when finishing it, else what the timer has so far. */
function minutesSpent(todo: TodoItem): number {
  return todo.minutesTaken ?? todo.minutesWorked ?? 0;
}

function inRange(todo: TodoItem, range: InsightRange, now: Date): boolean {
  const when = workedAt(todo);
  return !todo.dismissed && when >= rangeStart(range, now) && when <= now;
}

/** Time spent per course, most first; work with no course is grouped as "Other". */
export function hoursByCourse(
  todos: TodoItem[],
  range: InsightRange,
  now: Date,
): { course: string; minutes: number }[] {
  const totals = new Map<string, number>();
  for (const todo of todos) {
    const minutes = minutesSpent(todo);
    if (minutes > 0 && inRange(todo, range, now)) {
      const course = todo.course?.trim() || 'Other';
      totals.set(course, (totals.get(course) ?? 0) + minutes);
    }
  }
  return [...totals]
    .map(([course, minutes]) => ({ course, minutes }))
    .sort((a, b) => b.minutes - a.minutes || a.course.localeCompare(b.course));
}

export type KindStat = {
  /** "CS 124 MPs", "MATH 241 homework", or "Readings" for work with no course. */
  label: string;
  kind: WorkKind;
  count: number;
  averageMinutes: number;
  averageGuess: number;
};

/** For each kind of work (and course) you've finished and logged: how long it really took. */
export function howLongThingsTake(todos: TodoItem[], range: InsightRange, now: Date): KindStat[] {
  const groups = new Map<string, { kind: WorkKind; course: string; items: TodoItem[] }>();
  for (const todo of todos) {
    if (!todo.done || todo.minutesTaken === undefined || !inRange(todo, range, now)) {
      continue;
    }
    const kind = workKindOf(todo);
    const course = todo.course?.trim() ?? '';
    const key = `${kind}|${course}`;
    const group = groups.get(key) ?? { kind, course, items: [] };
    group.items.push(todo);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map(({ kind, course, items }) => {
      const average = (values: number[]) =>
        Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
      const names = KIND_NAMES[kind];
      const kindName = items.length === 1 ? names.one : names.many;
      return {
        label:
          course === ''
            ? kindName.charAt(0).toUpperCase() + kindName.slice(1)
            : `${course} ${kindName}`,
        kind,
        count: items.length,
        averageMinutes: average(items.map((todo) => todo.minutesTaken ?? 0)),
        averageGuess: average(items.map(startingGuess)),
      };
    })
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/** How the logged work compares with the guesses: 0.85 means it takes 85% of the guessed time. */
export function guessAccuracy(
  todos: TodoItem[],
  range: InsightRange,
  now: Date,
): { ratio: number; count: number } | null {
  const finished = todos.filter(
    (todo) => todo.done && todo.minutesTaken !== undefined && inRange(todo, range, now),
  );
  if (finished.length === 0) {
    return null;
  }
  const taken = finished.reduce((sum, todo) => sum + (todo.minutesTaken ?? 0), 0);
  const guessed = finished.reduce((sum, todo) => sum + startingGuess(todo), 0);
  return { ratio: taken / guessed, count: finished.length };
}

export type MorningStats = {
  /** Typical prep time over the range's complete mornings, or null with none. */
  typicalPrep: { minutes: number; mornings: number } | null;
  /** Average minutes late (negative is early) against the plan, or null with no planned mornings. */
  lateness: { averageMinutes: number; mornings: number; onTime: number } | null;
};

/** Prep time and leaving on time, from the morning popup's answers. */
export function morningStats(logs: MorningLog[], range: InsightRange, now: Date): MorningStats {
  const start = rangeStart(range, now);
  const inWindow = logs.filter((log) => {
    const when = new Date(log.wakeAt ?? log.date);
    return when >= start && when <= now;
  });
  const complete = inWindow.filter((log) => prepMinutesOf(log) !== null);
  const prepTimes = complete
    .map(prepMinutesOf)
    .filter((minutes): minutes is number => minutes !== null)
    .sort((a, b) => a - b);
  const middle = Math.floor(prepTimes.length / 2);
  const typicalPrep =
    prepTimes.length === 0
      ? null
      : {
          minutes:
            prepTimes.length % 2 === 1
              ? prepTimes[middle]
              : Math.round((prepTimes[middle - 1] + prepTimes[middle]) / 2),
          mornings: prepTimes.length,
        };

  const late = complete.flatMap((log) =>
    log.plannedLeaveAt === undefined || log.leaveAt === undefined
      ? []
      : [
          Math.round(
            (new Date(log.leaveAt).getTime() - new Date(log.plannedLeaveAt).getTime()) /
              MS_PER_MINUTE,
          ),
        ],
  );
  const lateness =
    late.length === 0
      ? null
      : {
          averageMinutes: Math.round(late.reduce((sum, value) => sum + value, 0) / late.length),
          mornings: late.length,
          onTime: late.filter((minutes) => minutes <= ON_TIME_MINUTES).length,
        };
  return { typicalPrep, lateness };
}
