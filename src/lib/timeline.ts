import type { PlannedTodo, StudyBlock } from '@/lib/homework-plan';
import type { PhoneEvent } from '@/lib/phone-calendar';
import { addDays, atMinutes, type ClassDay, startOfDay } from '@/lib/schedule';
import type { TodoItem } from '@/lib/todos';

export type TimelineKind =
  'wake' | 'leave' | 'class' | 'exam' | 'study' | 'suggested' | 'due' | 'event';

/** One row of the Day tab's timeline. */
export type TimelineItem = {
  id: string;
  kind: TimelineKind;
  start: Date;
  /** Null for moments (waking up, leaving, a deadline). */
  end: Date | null;
  title: string;
  detail: string;
  /** For a suggested session: the to-do and all of its sessions, so "Add" adds them together. */
  suggestion?: { todo: TodoItem; sessions: StudyBlock[] };
  /** The to-do a study session, deadline, or exam is for (its timer and its course color). */
  todo?: TodoItem;
};

/** When to wake up and leave for the trip the Day card shows, if any. */
export type TripTimes = {
  wakeAt: Date | null;
  leaveAt: Date;
  className: string;
  /** "26 min walk to Foellinger Auditorium" or "22 Illini from Gregory at Third". */
  detail: string;
};

/** At the same time, the order a person does things in. */
const KIND_ORDER: TimelineKind[] = [
  'wake',
  'leave',
  'class',
  'exam',
  'study',
  'suggested',
  'event',
  'due',
];

function sameTime(a: Date, b: Date): boolean {
  return a.getTime() === b.getTime();
}

function sessionTitle(todo: TodoItem): string {
  return `${todo.kind === 'exam' ? 'Study for' : 'Work on'} ${todo.title}`;
}

/**
 * Everything on one day, in time order: waking up and leaving for the shown trip, classes and
 * exams, study sessions (added or suggested), what's due, and other calendar events. A
 * calendar event that is really a class or an added study session (same times) shows once.
 */
export function buildTimeline({
  classDay,
  examIds,
  todos,
  plan,
  phoneEvents,
  trip,
}: {
  classDay: ClassDay;
  /** IDs of the day's "classes" that are really exams from the to-do list. */
  examIds: Set<string>;
  todos: TodoItem[];
  plan: PlannedTodo[];
  phoneEvents: PhoneEvent[];
  trip: TripTimes | null;
}): TimelineItem[] {
  const dayStart = startOfDay(classDay.date);
  const dayEnd = addDays(dayStart, 1);
  const onDay = (date: Date) => date >= dayStart && date < dayEnd;
  const items: TimelineItem[] = [];

  if (trip !== null) {
    if (trip.wakeAt !== null && onDay(trip.wakeAt)) {
      items.push({
        id: 'wake',
        kind: 'wake',
        start: trip.wakeAt,
        end: null,
        title: 'Wake up',
        detail: 'Time to get ready',
      });
    }
    if (onDay(trip.leaveAt)) {
      items.push({
        id: 'leave',
        kind: 'leave',
        start: trip.leaveAt,
        end: null,
        title: `Leave for ${trip.className}`,
        detail: trip.detail,
      });
    }
  }

  const classTimes: Date[] = [];
  for (const meeting of classDay.classes) {
    const start = atMinutes(dayStart, meeting.startMinutes);
    classTimes.push(start);
    const isExam = examIds.has(meeting.id);
    // An exam's "class" has its to-do's ID, so the timeline can show its course color.
    const examTodo = isExam ? todos.find((todo) => todo.id === meeting.id) : undefined;
    items.push({
      id: `class-${meeting.id}`,
      kind: isExam ? 'exam' : 'class',
      start,
      end: atMinutes(dayStart, meeting.endMinutes),
      title: isExam ? `${meeting.name} (exam)` : meeting.name,
      detail: meeting.building,
      ...(examTodo === undefined ? {} : { todo: examTodo }),
    });
  }

  const addedSessions: StudyBlock[] = [];
  for (const todo of todos) {
    if (todo.dismissed) {
      continue;
    }
    for (const [index, block] of (todo.studyBlocks ?? []).entries()) {
      const session = { start: new Date(block.start), end: new Date(block.end) };
      addedSessions.push(session);
      if (onDay(session.start)) {
        items.push({
          id: `study-${todo.id}-${index}`,
          kind: 'study',
          start: session.start,
          end: session.end,
          title: sessionTitle(todo),
          detail: todo.course ?? '',
          todo,
        });
      }
    }
    if (!todo.done && todo.kind !== 'exam' && todo.dueAt !== null && onDay(new Date(todo.dueAt))) {
      items.push({
        id: `due-${todo.id}`,
        kind: 'due',
        start: new Date(todo.dueAt),
        end: null,
        title: `${todo.title} due`,
        detail: todo.course ?? '',
        todo,
      });
    }
  }

  for (const planned of plan) {
    if (planned.status !== 'suggested') {
      continue;
    }
    planned.sessions.forEach((session, index) => {
      if (onDay(session.start)) {
        items.push({
          id: `suggested-${planned.todo.id}-${index}`,
          kind: 'suggested',
          start: session.start,
          end: session.end,
          title: sessionTitle(planned.todo),
          detail: planned.todo.course ?? '',
          suggestion: { todo: planned.todo, sessions: planned.sessions },
          todo: planned.todo,
        });
      }
    });
  }

  phoneEvents.forEach((event, index) => {
    const duplicate =
      classTimes.some((start) => sameTime(start, event.start)) ||
      addedSessions.some(
        (session) => sameTime(session.start, event.start) && sameTime(session.end, event.end),
      );
    if (onDay(event.start) && !duplicate) {
      items.push({
        id: `event-${index}-${event.start.getTime()}`,
        kind: 'event',
        start: event.start,
        end: event.end,
        title: event.title.trim() || 'Busy',
        detail: 'Calendar',
      });
    }
  });

  return items.sort(
    (a, b) =>
      a.start.getTime() - b.start.getTime() ||
      KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind),
  );
}

/** True once an item is over (a moment, once its time has come). */
export function isPast(item: TimelineItem, now: Date): boolean {
  return (item.end ?? item.start) <= now;
}
