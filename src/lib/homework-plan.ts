import { type Estimate, estimateFor, splitIntoSessions } from '@/lib/estimates';
import { addDays, atMinutes, type ClassMeeting, startOfDay } from '@/lib/schedule';
import { remainingMinutes } from '@/lib/study-timer';
import { examEvents, type TodoItem } from '@/lib/todos';

/** A stretch of time that's already taken: a class, an exam, or a calendar event. */
export type BusyTime = { start: Date; end: Date };

export type StudyBlock = { start: Date; end: Date };

/** What the plan says about one to-do. */
export type PlannedTodo = {
  todo: TodoItem;
  estimate: Estimate;
  /** "added": its sessions are in your calendar; "no-time": not even one session fits. */
  status: 'added' | 'suggested' | 'no-time';
  sessions: StudyBlock[];
  /** Minutes of the estimate that didn't fit before the deadline. */
  unplannedMinutes: number;
};

/** Homework fits between 9 AM and 10 PM. */
export const STUDY_DAY = { startHour: 9, endHour: 22 };
/**
 * Work due within this many days gets planned; later work waits until it's closer. Exam
 * studying starts at most this many days before the exam.
 */
export const PLAN_DAYS = 7;
/** No studying in the last 2 hours before an exam, to rest and get there. */
const EXAM_REST_MINUTES = 120;
/** The last 2 days before an exam get half again as much study time as earlier days. */
const FINAL_STUDY_DAYS = 2;
const FINAL_STUDY_DAYS_WEIGHT = 1.5;
/** A day's share of exam studying shorter than this moves to the next day. */
const MIN_SESSION_MINUTES = 30;
/** Time kept before and after a class or event, to walk to or from it. */
const BREAK_MINUTES = 15;
/** Blocks start on the quarter hour. */
const ROUND_MINUTES = 15;
const MS_PER_MINUTE = 60_000;

function plusMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * MS_PER_MINUTE);
}

function roundUpToQuarterHour(date: Date): Date {
  const step = ROUND_MINUTES * MS_PER_MINUTE;
  return new Date(Math.ceil(date.getTime() / step) * step);
}

/** Each class meeting as a dated stretch of time, on every day from `from` for `days` days. */
export function classBusyTimes(classes: ClassMeeting[], from: Date, days: number): BusyTime[] {
  const busy: BusyTime[] = [];
  for (let offset = 0; offset <= days; offset++) {
    const day = addDays(startOfDay(from), offset);
    for (const meeting of classes) {
      if (meeting.days.includes(day.getDay())) {
        busy.push({
          start: atMinutes(day, meeting.startMinutes),
          end: atMinutes(day, meeting.endMinutes),
        });
      }
    }
  }
  return busy;
}

/**
 * Free stretches between `from` and `until`, inside study hours on each day, with a break
 * kept around each busy time. Each gap starts on a quarter hour.
 */
export function freeGaps(busy: BusyTime[], from: Date, until: Date): BusyTime[] {
  const padded = busy
    .map((time) => ({
      start: plusMinutes(time.start, -BREAK_MINUTES),
      end: plusMinutes(time.end, BREAK_MINUTES),
    }))
    .sort((a, b) => a.start.getTime() - b.start.getTime());
  const gaps: BusyTime[] = [];
  for (let day = startOfDay(from); day < until; day = addDays(day, 1)) {
    const dayStart = atMinutes(day, STUDY_DAY.startHour * 60);
    const dayEnd = atMinutes(day, STUDY_DAY.endHour * 60);
    let cursor = roundUpToQuarterHour(new Date(Math.max(dayStart.getTime(), from.getTime())));
    const end = new Date(Math.min(dayEnd.getTime(), until.getTime()));
    for (const time of padded) {
      if (time.end <= cursor || time.start >= end) {
        continue;
      }
      if (time.start > cursor) {
        gaps.push({ start: cursor, end: time.start });
      }
      cursor = roundUpToQuarterHour(new Date(Math.max(cursor.getTime(), time.end.getTime())));
    }
    if (cursor < end) {
      gaps.push({ start: cursor, end });
    }
  }
  return gaps;
}

/** To-dos worth planning: unfinished work due, and exams starting, between now and a week out. */
function plannableTodos(todos: TodoItem[], now: Date): TodoItem[] {
  const latest = addDays(now, PLAN_DAYS);
  return todos
    .filter((todo) => {
      if (todo.done || todo.dismissed || todo.dueAt === null) {
        return false;
      }
      const due = new Date(todo.dueAt);
      return due > now && due <= latest;
    })
    .sort((a, b) => (a.dueAt ?? '').localeCompare(b.dueAt ?? ''));
}

type Placement = { sessions: StudyBlock[]; unplannedMinutes: number };

/** Puts each session in the earliest free gap between `from` and `until`, and marks it busy. */
function placeSessions(lengths: number[], busy: BusyTime[], from: Date, until: Date): Placement {
  const sessions: StudyBlock[] = [];
  let unplannedMinutes = 0;
  for (const length of lengths) {
    const gap = freeGaps(busy, from, until).find(
      (free) => plusMinutes(free.start, length) <= free.end,
    );
    if (gap === undefined) {
      unplannedMinutes += length;
      continue;
    }
    const session = { start: gap.start, end: plusMinutes(gap.start, length) };
    sessions.push(session);
    busy.push(session);
  }
  return { sessions, unplannedMinutes };
}

/**
 * Spreads exam studying over the days before it (at most a week), about one sitting a day,
 * with more in the last two days and nothing in the two hours before it starts. Time that
 * doesn't fit on a day moves to the next one.
 */
function planExamStudy(examStart: Date, minutes: number, busy: BusyTime[], now: Date): Placement {
  const until = plusMinutes(examStart, -EXAM_REST_MINUTES);
  let lastDay = startOfDay(until);
  if (atMinutes(lastDay, STUDY_DAY.startHour * 60 + MIN_SESSION_MINUTES) > until) {
    lastDay = addDays(lastDay, -1); // The exam is too early in the day to study that morning.
  }
  const firstDay = new Date(
    Math.max(startOfDay(now).getTime(), addDays(startOfDay(examStart), -PLAN_DAYS).getTime()),
  );
  const days: Date[] = [];
  for (let day = firstDay; day <= lastDay; day = addDays(day, 1)) {
    days.push(day);
  }
  const weights = days.map((_, index) =>
    index >= days.length - FINAL_STUDY_DAYS ? FINAL_STUDY_DAYS_WEIGHT : 1,
  );
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);

  const sessions: StudyBlock[] = [];
  let carried = 0;
  let weightSoFar = 0;
  let plannedSoFar = 0;
  for (const [index, day] of days.entries()) {
    // Rounding the running total keeps the days adding up to exactly the estimate.
    weightSoFar += weights[index];
    const target =
      Math.round((minutes * weightSoFar) / totalWeight / ROUND_MINUTES) * ROUND_MINUTES;
    const wanted = target - plannedSoFar + carried;
    plannedSoFar = target;
    carried = 0;
    if (wanted < MIN_SESSION_MINUTES) {
      carried = wanted;
      continue;
    }
    const from = new Date(Math.max(now.getTime(), day.getTime()));
    const dayUntil = new Date(Math.min(until.getTime(), addDays(day, 1).getTime()));
    const placed = placeSessions(splitIntoSessions(wanted), busy, from, dayUntil);
    sessions.push(...placed.sessions);
    carried = placed.unplannedMinutes;
  }
  // A rounding leftover under half an hour isn't worth a warning.
  return { sessions, unplannedMinutes: carried >= MIN_SESSION_MINUTES ? carried : 0 };
}

/**
 * Plans the work due in the next week, soonest first. A task's estimate is split into sessions
 * of up to 2 hours, each in the earliest free gap that ends before it's due; an exam's study
 * time is spread over the days before it. Sessions already added to the calendar are kept and
 * count as busy, so nothing is planned twice or on top of something else.
 */
export function planHomework({
  todos,
  classes,
  calendarBusy,
  now,
}: {
  todos: TodoItem[];
  classes: ClassMeeting[];
  calendarBusy: BusyTime[];
  now: Date;
}): PlannedTodo[] {
  const candidates = plannableTodos(todos, now);
  const busy: BusyTime[] = [
    ...classBusyTimes(classes, now, PLAN_DAYS),
    ...examEvents(todos),
    ...calendarBusy,
  ];
  const addedSessions = (todo: TodoItem): StudyBlock[] =>
    (todo.studyBlocks ?? []).map((block) => ({
      start: new Date(block.start),
      end: new Date(block.end),
    }));
  for (const todo of candidates) {
    busy.push(...addedSessions(todo));
  }

  return candidates.map((todo): PlannedTodo => {
    const estimate = estimateFor(todo, todos);
    const added = addedSessions(todo);
    if (added.length > 0) {
      return { todo, estimate, status: 'added', sessions: added, unplannedMinutes: 0 };
    }
    const due = new Date(todo.dueAt ?? now);
    // Time already put in with the study timer comes off what's left to plan.
    const left = remainingMinutes(estimate.minutes, todo.minutesWorked ?? 0);
    const { sessions, unplannedMinutes } =
      todo.kind === 'exam'
        ? planExamStudy(due, left, busy, now)
        : placeSessions(splitIntoSessions(left), busy, now, due);
    sessions.sort((a, b) => a.start.getTime() - b.start.getTime());
    const status = sessions.length === 0 ? 'no-time' : 'suggested';
    return { todo, estimate, status, sessions, unplannedMinutes };
  });
}
