import type { CanvasStatus } from '@/lib/canvas-api';
import { buildingFromLocation } from '@/lib/class-import';
import { WORK_KINDS, type WorkKind } from '@/lib/estimates';
import { addDays, type DatedEvent, startOfDay } from '@/lib/schedule';

export type TodoItem = {
  id: string;
  title: string;
  /** ISO date-time it's due, or null for a to-do with no deadline. */
  dueAt: string | null;
  done: boolean;
  /** ISO date-time it was added, so items with no due date keep a stable order. */
  createdAt: string;
  /** "exam" for things to show up to (planned like a class on that day); otherwise a task. */
  kind?: 'task' | 'exam';
  /** Where an exam is; used to plan the trip there. */
  location?: string;
  /** ISO date-time an exam ends. */
  endsAt?: string | null;
  /** Set for to-dos that came from the Canvas feed. */
  source?: 'canvas';
  /** Canvas's ID for the assignment or event, so re-syncs update it instead of copying it. */
  canvasId?: string;
  /** Course code, like "CS 124". */
  course?: string;
  /** Where to open it in Canvas. */
  url?: string;
  /** A Canvas item you deleted: kept (hidden) so the next sync doesn't bring it back. */
  dismissed?: boolean;
  /** The homework sessions you added to your calendar for it, so they aren't planned again. */
  studyBlocks?: StudySessionRecord[];
  /** When the study timer ran for it (ISO times), to tell a session you did from one you missed. */
  workSessions?: { start: string; end: string }[];
  /** What kind of work it is, as sorted by Gemini; keyword rules decide until then. */
  workKind?: WorkKind;
  /** Gemini's guess of how long it takes, in minutes. */
  guessMinutes?: number;
  /** How long it really took, logged when it was checked off. */
  minutesTaken?: number;
  /** Time put in so far with the study timer, in minutes. */
  minutesWorked?: number;
  /** Whether Canvas shows it turned in, missing, or not yet (needs a Canvas access token). */
  canvasStatus?: CanvasStatus;
  /** Canvas checked it off once, so unchecking it by hand sticks. */
  checkedByCanvas?: boolean;
};

const CANVAS_STATUSES: CanvasStatus[] = ['submitted', 'missing', 'unsubmitted', 'excused'];

/** A study session in your calendar (ISO times). */
export type StudySessionRecord = {
  start: string;
  end: string;
  /** The calendar event's ID, so the session can be moved if you miss it. */
  eventId?: string;
  /** You undid a move, so this session stays where it is even though it passed. */
  stayPut?: boolean;
};

export type TodoSection = { title: string; items: TodoItem[] };

function isStudyBlock(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const block = value as Record<string, unknown>;
  return (
    typeof block.start === 'string' &&
    typeof block.end === 'string' &&
    (block.eventId === undefined || typeof block.eventId === 'string') &&
    (block.stayPut === undefined || typeof block.stayPut === 'boolean')
  );
}

export function isTodoItem(value: unknown): value is TodoItem {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === 'string' &&
    typeof item.title === 'string' &&
    (item.dueAt === null || typeof item.dueAt === 'string') &&
    typeof item.done === 'boolean' &&
    typeof item.createdAt === 'string' &&
    (item.kind === undefined || item.kind === 'task' || item.kind === 'exam') &&
    (item.location === undefined || typeof item.location === 'string') &&
    (item.endsAt === undefined || item.endsAt === null || typeof item.endsAt === 'string') &&
    (item.source === undefined || item.source === 'canvas') &&
    [item.dismissed, item.checkedByCanvas].every(
      (flag) => flag === undefined || typeof flag === 'boolean',
    ) &&
    (item.canvasStatus === undefined ||
      CANVAS_STATUSES.includes(item.canvasStatus as CanvasStatus)) &&
    [item.studyBlocks, item.workSessions].every(
      (blocks) => blocks === undefined || (Array.isArray(blocks) && blocks.every(isStudyBlock)),
    ) &&
    (item.workKind === undefined || WORK_KINDS.includes(item.workKind as WorkKind)) &&
    [item.guessMinutes, item.minutesTaken, item.minutesWorked].every(
      (minutes) => minutes === undefined || (typeof minutes === 'number' && minutes > 0),
    ) &&
    [item.canvasId, item.course, item.url].every(
      (field) => field === undefined || typeof field === 'string',
    )
  );
}

const ONE_HOUR_MS = 60 * 60 * 1000;

/** Upcoming exams with a place, ready for the morning plan to treat like classes. */
export function examEvents(todos: TodoItem[]): DatedEvent[] {
  return todos.flatMap((todo) => {
    if (
      todo.kind !== 'exam' ||
      todo.done ||
      todo.dismissed ||
      todo.dueAt === null ||
      !todo.location?.trim()
    ) {
      return [];
    }
    const start = new Date(todo.dueAt);
    const end = todo.endsAt ? new Date(todo.endsAt) : new Date(start.getTime() + ONE_HOUR_MS);
    return [
      { id: todo.id, name: todo.title, building: buildingFromLocation(todo.location), start, end },
    ];
  });
}

/** How long after an exam the app still asks how long you studied for it. */
const EXAM_LOG_DAYS = 3;

/**
 * An exam that ended in the last few days and isn't checked off yet, so the app can ask how
 * long you studied (and then mark it done). Soonest-ended first.
 */
export function examToLog(todos: TodoItem[], now: Date): TodoItem | undefined {
  const earliest = addDays(now, -EXAM_LOG_DAYS);
  const endOf = (todo: TodoItem) =>
    todo.endsAt
      ? new Date(todo.endsAt)
      : new Date(new Date(todo.dueAt ?? 0).getTime() + ONE_HOUR_MS);
  return todos
    .filter(
      (todo) =>
        todo.kind === 'exam' &&
        !todo.done &&
        !todo.dismissed &&
        todo.dueAt !== null &&
        endOf(todo) < now &&
        endOf(todo) > earliest,
    )
    .sort((a, b) => endOf(a).getTime() - endOf(b).getTime())[0];
}

/**
 * Groups unfinished to-dos by when they're due, soonest first, leaving out empty groups.
 * "This week" means the rest of the next 7 days after tomorrow.
 */
export function groupTodos(items: TodoItem[], now: Date): TodoSection[] {
  const today = startOfDay(now).getTime();
  const tomorrow = addDays(startOfDay(now), 1).getTime();
  const dayAfterTomorrow = addDays(startOfDay(now), 2).getTime();
  const nextWeek = addDays(startOfDay(now), 7).getTime();

  const sections: TodoSection[] = [
    { title: 'Overdue', items: [] },
    { title: 'Today', items: [] },
    { title: 'Tomorrow', items: [] },
    { title: 'This week', items: [] },
    { title: 'Later', items: [] },
    { title: 'No due date', items: [] },
  ];
  const [overdue, dueToday, dueTomorrow, thisWeek, later, noDate] = sections;

  const open = items.filter((item) => !item.done && !item.dismissed);
  const byDueDate = [...open].sort(
    (a, b) =>
      (a.dueAt ?? '').localeCompare(b.dueAt ?? '') || a.createdAt.localeCompare(b.createdAt),
  );
  for (const item of byDueDate) {
    const due = item.dueAt === null ? null : new Date(item.dueAt).getTime();
    if (due === null) {
      noDate.items.push(item);
    } else if (due < now.getTime()) {
      overdue.items.push(item);
    } else if (due < tomorrow && due >= today) {
      dueToday.items.push(item);
    } else if (due < dayAfterTomorrow) {
      dueTomorrow.items.push(item);
    } else if (due < nextWeek) {
      thisWeek.items.push(item);
    } else {
      later.items.push(item);
    }
  }
  return sections.filter((section) => section.items.length > 0);
}

/** The to-dos to show: everything except Canvas items you deleted. */
export function visibleTodos(todos: TodoItem[]): TodoItem[] {
  return todos.filter((todo) => !todo.dismissed);
}

/** True when two to-dos are the same: same title (ignoring case) and same due time. */
export function isSameTodo(
  a: Pick<TodoItem, 'title' | 'dueAt'>,
  b: Pick<TodoItem, 'title' | 'dueAt'>,
): boolean {
  return a.title.trim().toLowerCase() === b.title.trim().toLowerCase() && a.dueAt === b.dueAt;
}

/** Keeps the first of each set of duplicate to-dos, in their original order. */
export function removeDuplicateTodos<T extends Pick<TodoItem, 'title' | 'dueAt'>>(todos: T[]): T[] {
  return todos.filter(
    (todo, index) => !todos.slice(0, index).some((earlier) => isSameTodo(earlier, todo)),
  );
}
