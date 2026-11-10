import {
  type BusyTime,
  classBusyTimes,
  freeGaps,
  PLAN_DAYS,
  type StudyBlock,
} from '@/lib/homework-plan';
import { addDays, type ClassMeeting } from '@/lib/schedule';
import { examEvents, type StudySessionRecord, type TodoItem } from '@/lib/todos';

/** One missed session and where it goes: a new time, or null when nothing fits before it's due. */
export type SessionMove = {
  todo: TodoItem;
  /** Which of the to-do's sessions (index into `studyBlocks`). */
  index: number;
  from: StudyBlock;
  to: StudyBlock | null;
};

function toBlock(record: { start: string; end: string }): StudyBlock {
  return { start: new Date(record.start), end: new Date(record.end) };
}

function overlaps(a: StudyBlock, b: StudyBlock): boolean {
  return a.start < b.end && b.start < a.end;
}

/**
 * True for a calendar session that's over without being used: the work isn't checked off, the
 * deadline hasn't passed, and the study timer never ran during it. A session you put back with
 * Undo stays where it is.
 */
export function isMissedSession(todo: TodoItem, record: StudySessionRecord, now: Date): boolean {
  if (todo.done || todo.dismissed || record.stayPut || todo.dueAt === null) {
    return false;
  }
  const session = toBlock(record);
  if (session.end > now || new Date(todo.dueAt) <= now) {
    return false;
  }
  return !(todo.workSessions ?? []).some((worked) => overlaps(session, toBlock(worked)));
}

/**
 * Where each missed session goes: the earliest free gap of the same length before its
 * deadline (and within the week the planner looks at), soonest deadline first, avoiding
 * classes, exams, calendar events, other sessions, and each other.
 */
export function planSessionMoves({
  todos,
  classes,
  calendarBusy,
  now,
}: {
  todos: TodoItem[];
  classes: ClassMeeting[];
  calendarBusy: BusyTime[];
  now: Date;
}): SessionMove[] {
  const busy: BusyTime[] = [
    ...classBusyTimes(classes, now, PLAN_DAYS),
    ...examEvents(todos),
    ...calendarBusy,
    ...todos.flatMap((todo) => (todo.studyBlocks ?? []).map(toBlock)),
  ];
  const horizon = addDays(now, PLAN_DAYS);
  const moves: SessionMove[] = [];
  const withMissed = todos
    .filter((todo) => (todo.studyBlocks ?? []).some((record) => isMissedSession(todo, record, now)))
    .sort((a, b) => (a.dueAt ?? '').localeCompare(b.dueAt ?? ''));
  for (const todo of withMissed) {
    const due = new Date(todo.dueAt ?? now);
    const until = due < horizon ? due : horizon;
    (todo.studyBlocks ?? []).forEach((record, index) => {
      if (!isMissedSession(todo, record, now)) {
        return;
      }
      const from = toBlock(record);
      const length = from.end.getTime() - from.start.getTime();
      const gap = freeGaps(busy, now, until).find(
        (free) => free.end.getTime() - free.start.getTime() >= length,
      );
      const to =
        gap === undefined
          ? null
          : { start: gap.start, end: new Date(gap.start.getTime() + length) };
      if (to !== null) {
        busy.push(to);
      }
      moves.push({ todo, index, from, to });
    });
  }
  return moves;
}
