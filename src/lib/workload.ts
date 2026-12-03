import { estimateFor } from '@/lib/estimates';
import { isFinal } from '@/lib/homework-plan';
import { addDays, startOfDay } from '@/lib/schedule';
import type { TodoItem } from '@/lib/todos';

/** How many days the week view shows, starting today. */
export const WEEK_VIEW_DAYS = 7;
/** A day with this much work due is "busy"; with the larger amount, "heavy". */
export const BUSY_MINUTES = 120;
export const HEAVY_MINUTES = 240;

export type LoadLevel = 'free' | 'light' | 'busy' | 'heavy';

export type DueItem = { todo: TodoItem; minutes: number };

export type DayLoad = {
  /** Midnight at the start of the day. */
  date: Date;
  /**
   * Estimated time for everything due that day (for midterms, study time), in minutes. A final's
   * studying is spread over the 10 days before it, so it doesn't count on the final's day.
   */
  minutes: number;
  level: LoadLevel;
  /** What's due that day, soonest first, each with its estimate. */
  items: DueItem[];
};

export function loadLevel(minutes: number): LoadLevel {
  if (minutes === 0) {
    return 'free';
  }
  if (minutes >= HEAVY_MINUTES) {
    return 'heavy';
  }
  return minutes >= BUSY_MINUTES ? 'busy' : 'light';
}

/**
 * How much work is due on each of the next 7 days, using each to-do's time estimate, so an
 * MP counts for more than a reading. Finished and deleted items don't count.
 */
export function weekWorkload(todos: TodoItem[], now: Date): DayLoad[] {
  const today = startOfDay(now);
  const days: DayLoad[] = Array.from({ length: WEEK_VIEW_DAYS }, (_, offset) => ({
    date: addDays(today, offset),
    minutes: 0,
    level: 'free',
    items: [],
  }));
  const open = todos
    .filter((todo) => !todo.done && !todo.dismissed && todo.dueAt !== null)
    .sort((a, b) => (a.dueAt ?? '').localeCompare(b.dueAt ?? ''));
  for (const todo of open) {
    const due = new Date(todo.dueAt ?? 0);
    const day = days.find((candidate) => candidate.date <= due && due < addDays(candidate.date, 1));
    if (day !== undefined) {
      const { minutes } = estimateFor(todo, todos);
      day.items.push({ todo, minutes });
      day.minutes += isFinal(todo) ? 0 : minutes;
    }
  }
  return days.map((day) => ({ ...day, level: loadLevel(day.minutes) }));
}

/** The heaviest day if any day is heavy; the earliest one when two tie. */
export function crunchDay(days: DayLoad[]): DayLoad | undefined {
  return days
    .filter((day) => day.level === 'heavy')
    .reduce<DayLoad | undefined>(
      (heaviest, day) =>
        heaviest === undefined || day.minutes > heaviest.minutes ? day : heaviest,
      undefined,
    );
}
