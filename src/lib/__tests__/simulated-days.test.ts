/**
 * Simulated days: hundreds of made-up weeks (random classes, prep times, buffers, walks, to-dos,
 * exams, and calendar events) run through the planner, checking what must always hold, whatever
 * the schedule: you wake up before you leave and leave before class, homework never lands on a
 * class or after its due time, and reminders come before the trip. A third of the weeks are the
 * daylight-saving weeks, where "minutes after midnight" math usually breaks.
 *
 * The weeks come from a fixed seed, so a failure repeats exactly; each failure message names the
 * week (its number and seed) and what went wrong.
 */
import type { CommuteRoute } from '@/lib/google-routes';
import { type BusyTime, classBusyTimes, planHomework, STUDY_DAY } from '@/lib/homework-plan';
import { HEADS_UP_MINUTES, remindersForLeg, upcomingLegs } from '@/lib/leave-reminders';
import {
  addDays,
  arriveByTime,
  atMinutes,
  chooseTrip,
  type ClassMeeting,
  findNextClassDay,
  planMorning,
  startOfDay,
  walkingLeaveTime,
} from '@/lib/schedule';
import type { Semester } from '@/lib/semester';
import { examEvents, type TodoItem } from '@/lib/todos';

const SEED = 124;
const WEEKS = 400;
const MS_PER_MINUTE = 60_000;
const HOME = { latitude: 40.1015, longitude: -88.2363 };
const BUILDINGS = ['Siebel Center', 'Lincoln Hall', 'Foellinger Auditorium', 'CIF', 'Altgeld Hall'];

/**
 * Mondays of ordinary weeks, and the Thursdays before both daylight-saving Sundays, as
 * [year, month from 0, day]; made into dates only once the time zone is set.
 */
type YearMonthDay = [number, number, number];
const ORDINARY_WEEKS: YearMonthDay[] = [
  [2026, 8, 14],
  [2026, 10, 9],
  [2027, 1, 1],
];
const DST_WEEKS: YearMonthDay[] = [
  [2026, 9, 29],
  [2027, 2, 11],
];

/** A small seeded random number generator (mulberry32), so every run makes the same weeks. */
function makeRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Week = {
  number: number;
  classes: ClassMeeting[];
  todos: TodoItem[];
  calendarBusy: BusyTime[];
  prepMinutes: number;
  bufferMinutes: number;
  walkMinutes: number;
  /** Times during the week to ask the planner at. */
  moments: Date[];
  /** Half the weeks have semester dates: a day off or two, a cancelled class, maybe the end. */
  semester: Semester | undefined;
};

const key = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/**
 * Semester dates for half the weeks, from their own seeded numbers so every other part of each
 * week stays exactly as it was: 1–3 days off, one class cancelled on one day, and sometimes the
 * last class day in the middle of the week.
 */
function makeSemester(
  number: number,
  weekStart: Date,
  classes: ClassMeeting[],
): Semester | undefined {
  if (number % 2 === 1) {
    return undefined;
  }
  const random = makeRandom(number + 2_000_000);
  const between = (low: number, high: number) => low + Math.floor(random() * (high - low + 1));
  const offStart = addDays(weekStart, between(0, 6));
  const cancelledClass = classes[between(0, classes.length - 1)];
  return {
    name: 'Simulated',
    firstDay: '2000-01-01',
    lastClassDay: random() < 0.25 ? key(addDays(weekStart, between(1, 5))) : '2099-12-31',
    readingDay: '2099-12-31',
    finalsStart: '2099-12-31',
    finalsEnd: '2099-12-31',
    daysOff: [
      { name: 'Day off', start: key(offStart), end: key(addDays(offStart, between(0, 2))) },
    ],
    cancelled: [{ classId: cancelledClass.id, date: key(addDays(weekStart, between(0, 6))) }],
  };
}

/** Whether a class meets on a date, worked out the slow way, apart from the code under test. */
function meetsSlowly(meeting: ClassMeeting, date: Date, semester: Semester | undefined): boolean {
  if (!meeting.days.includes(date.getDay())) {
    return false;
  }
  if (semester === undefined) {
    return true;
  }
  const day = key(date);
  const inBreak = semester.daysOff.some((off) => off.start <= day && day <= off.end);
  const cancelled = semester.cancelled.some((c) => c.classId === meeting.id && c.date === day);
  return day >= semester.firstDay && day <= semester.lastClassDay && !inBreak && !cancelled;
}

function makeWeek(number: number, random: () => number): Week {
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
  const between = (low: number, high: number) => low + Math.floor(random() * (high - low + 1));
  const isDstWeek = number % 3 === 0;
  const [year, month, day] = pick(isDstWeek ? DST_WEEKS : ORDINARY_WEEKS);
  const weekStart = new Date(year, month, day);

  const classes: ClassMeeting[] = Array.from({ length: between(1, 6) }, (_, index) => {
    // Mostly on the hour or half hour, like real classes, sometimes at odd five-minute marks.
    const startMinutes = random() < 0.8 ? between(14, 38) * 30 : between(84, 228) * 5;
    const days = [...new Set(Array.from({ length: between(1, 3) }, () => between(0, 6)))];
    return {
      id: `class-${index}`,
      name: `Class ${index}`,
      building: random() < 0.1 ? '' : pick(BUILDINGS),
      days,
      startMinutes,
      endMinutes: startMinutes + pick([50, 80, 110]),
    };
  });

  const moments = Array.from({ length: 12 }, () =>
    atMinutes(addDays(weekStart, between(0, 6)), between(0, 24 * 60 - 1)),
  );
  const now = moments[0];
  const minutesFromNow = (minutes: number) => new Date(now.getTime() + minutes * MS_PER_MINUTE);

  const todos: TodoItem[] = Array.from({ length: between(0, 8) }, (_, index): TodoItem => {
    const due = minutesFromNow(between(-24 * 60, 9 * 24 * 60));
    const isExam = random() < 0.25;
    return {
      id: `todo-${index}`,
      title: isExam ? `Midterm ${index}` : pick(['MP', 'Essay', 'Reading', 'Problem set', 'Lab']),
      dueAt: due.toISOString(),
      done: random() < 0.15,
      createdAt: now.toISOString(),
      ...(isExam
        ? { kind: 'exam' as const, location: pick(BUILDINGS), endsAt: null }
        : { kind: 'task' as const }),
      ...(random() < 0.2 ? { minutesWorked: between(10, 200) } : {}),
    };
  });

  // Half the weeks get 1–4 finals up to 10 days out, from a separate generator so the rest of
  // each week is the same as before.
  const finalsRandom = makeRandom(number + 1_000_000);
  const finalsBetween = (low: number, high: number) =>
    low + Math.floor(finalsRandom() * (high - low + 1));
  if (number % 2 === 0) {
    for (let index = 0; index < finalsBetween(1, 4); index++) {
      const start = minutesFromNow(finalsBetween(12 * 60, 10 * 24 * 60));
      todos.push({
        id: `final-${index}`,
        title: `Final ${index}`,
        dueAt: start.toISOString(),
        done: false,
        createdAt: now.toISOString(),
        kind: 'exam',
        location: BUILDINGS[index % BUILDINGS.length],
        endsAt: new Date(start.getTime() + 180 * MS_PER_MINUTE).toISOString(),
        guessMinutes: finalsBetween(4, 20) * 60,
      });
    }
  }

  const calendarBusy: BusyTime[] = Array.from({ length: between(0, 4) }, () => {
    const start = minutesFromNow(between(0, 7 * 24 * 60));
    return { start, end: new Date(start.getTime() + between(30, 180) * MS_PER_MINUTE) };
  });

  return {
    number,
    classes,
    todos,
    calendarBusy,
    semester: makeSemester(number, weekStart, classes),
    prepMinutes: between(10, 120),
    bufferMinutes: between(0, 20),
    walkMinutes: between(2, 40),
    moments,
  };
}

/** Collects every broken rule, so one run shows them all instead of stopping at the first. */
type Problems = string[];

/** How much the weeks really exercised, so the checks can't pass by checking nothing. */
const tally = {
  sessions: 0,
  dstDaySessions: 0,
  mornings: 0,
  dstDayMornings: 0,
  reminders: 0,
  daysOffReminders: 0,
};

/** True on a day whose clock jumps (25 or 23 hours long). */
function isDstDay(date: Date): boolean {
  const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const nextMidnight = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
  return nextMidnight.getTime() - midnight.getTime() !== 24 * 60 * MS_PER_MINUTE;
}

function overlaps(a: { start: Date; end: Date }, b: { start: Date; end: Date }): boolean {
  return a.start < b.end && b.start < a.end;
}

function clock(date: Date): string {
  return date.toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * The clock time on a day, built with the Date constructor rather than the app's `atMinutes`:
 * a check that reuses the code it checks agrees with that code's mistakes.
 */
function clockOn(day: Date, minutesAfterMidnight: number): Date {
  const hours = Math.floor(minutesAfterMidnight / 60);
  return new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    hours,
    minutesAfterMidnight % 60,
  );
}

/** Every meeting of every class from a day before `from` to `days` days after, as dated times. */
function classTimes(classes: ClassMeeting[], from: Date, days: number): BusyTime[] {
  const times: BusyTime[] = [];
  for (let offset = -1; offset <= days; offset++) {
    const day = new Date(from.getFullYear(), from.getMonth(), from.getDate() + offset);
    for (const meeting of classes.filter((each) => each.days.includes(day.getDay()))) {
      times.push({
        start: clockOn(day, meeting.startMinutes),
        end: clockOn(day, meeting.endMinutes),
      });
    }
  }
  return times;
}

/** True when `date` reads `minutesAfterMidnight` on a clock, like 9:30 AM for 570. */
function readsOnClock(date: Date, minutesAfterMidnight: number): boolean {
  return date.getHours() * 60 + date.getMinutes() === minutesAfterMidnight;
}

function checkHomework(week: Week, problems: Problems): void {
  const now = week.moments[0];
  const plan = planHomework({
    todos: week.todos,
    classes: week.classes,
    calendarBusy: week.calendarBusy,
    now,
  });
  const busy = [
    ...classTimes(week.classes, now, 11),
    ...examEvents(week.todos),
    ...week.calendarBusy,
  ];
  const allSessions: { title: string; start: Date; end: Date }[] = [];

  for (const { todo, sessions, unplannedMinutes, status } of plan) {
    const due = new Date(todo.dueAt ?? '');
    const say = (rule: string) => problems.push(`${todo.title} (due ${clock(due)}): ${rule}`);
    if (todo.done || due <= now) {
      say('a finished or past-due to-do was planned');
    }
    for (const session of sessions) {
      const when = `${clock(session.start)}–${clock(session.end)}`;
      if (session.end <= session.start) {
        say(`session ${when} ends before it starts`);
      }
      if (session.start < now) {
        say(`session ${when} is in the past (now is ${clock(now)})`);
      }
      const latest = todo.kind === 'exam' ? new Date(due.getTime() - 120 * MS_PER_MINUTE) : due;
      if (session.end > latest) {
        say(`session ${when} runs past ${todo.kind === 'exam' ? 'the exam’s rest time' : 'due'}`);
      }
      const dayStart = clockOn(session.start, STUDY_DAY.startHour * 60);
      const dayEnd = clockOn(session.start, STUDY_DAY.endHour * 60);
      if (session.start < dayStart || session.end > dayEnd) {
        say(`session ${when} is outside 9 AM–10 PM`);
      }
      if (session.start.getMinutes() % 15 !== 0) {
        say(`session ${when} doesn't start on a quarter hour`);
      }
      const clash = busy.find((time) => overlaps(time, session));
      if (clash !== undefined) {
        say(`session ${when} lands on something busy at ${clock(clash.start)}`);
      }
      allSessions.push({ title: todo.title, ...session });
      tally.sessions += 1;
      tally.dstDaySessions += isDstDay(session.start) ? 1 : 0;
    }
    if (status === 'no-time' && sessions.length > 0) {
      say('marked "no time" but has sessions');
    }
    if (unplannedMinutes < 0) {
      say(`${unplannedMinutes} unplanned minutes`);
    }
  }
  const finalDays = new Set(
    week.todos
      .filter((todo) => todo.kind === 'exam' && /final/i.test(todo.title) && !todo.done)
      .map((todo) => new Date(todo.dueAt ?? '').toDateString()),
  );
  const perDay = new Map<string, number>();
  for (const session of allSessions) {
    const day = session.start.toDateString();
    perDay.set(
      day,
      (perDay.get(day) ?? 0) + (session.end.getTime() - session.start.getTime()) / MS_PER_MINUTE,
    );
  }
  for (const [day, used] of perDay) {
    const cap = finalDays.has(day) ? 120 : 240;
    if (used > cap) {
      problems.push(`${day} has ${used} minutes planned, over its ${cap}-minute cap`);
    }
  }
  allSessions.forEach((session, index) => {
    const clash = allSessions.slice(index + 1).find((other) => overlaps(other, session));
    if (clash !== undefined) {
      problems.push(
        `${session.title} and ${clash.title} are both planned at ${clock(session.start)}`,
      );
    }
  });
}

/** The first class start after `now`, found the slow, obvious way, to compare the planner with. */
function nextClassStart(classes: ClassMeeting[], now: Date): Date | null {
  return (
    classTimes(classes, now, 8)
      .map((time) => time.start)
      .filter((start) => start > now)
      .sort((a, b) => a.getTime() - b.getTime())[0] ?? null
  );
}

function checkTripsAndMornings(week: Week, problems: Problems): void {
  for (const now of week.moments) {
    const at = ` (now ${clock(now)})`;
    const expected = nextClassStart(week.classes, now);
    const classDay = findNextClassDay(week.classes, now);
    const firstStart =
      classDay === null ? null : atMinutes(classDay.date, classDay.classes[0].startMinutes);
    if (firstStart?.getTime() !== expected?.getTime()) {
      // Only today's later classes may come before the next class day's first one.
      const isLaterToday =
        expected !== null && startOfDay(expected).getTime() === startOfDay(now).getTime();
      if (!isLaterToday) {
        problems.push(
          `next class day starts ${firstStart && clock(firstStart)}, but the next class is ${expected && clock(expected)}${at}`,
        );
      }
    }

    const trip = chooseTrip(week.classes, now);
    if (trip.kind === 'none' && expected !== null) {
      problems.push(`no trip planned, but a class starts ${clock(expected)}${at}`);
    }
    if (trip.kind === 'next-class') {
      const startsAt = atMinutes(trip.classDay.date, trip.nextClass.startMinutes);
      if (startsAt.getTime() !== expected?.getTime()) {
        problems.push(`heading to a class at ${clock(startsAt)}, not the next one${at}`);
      }
    }
    if (trip.kind === 'morning') {
      const [firstClass] = trip.classDay.classes;
      const startsAt = atMinutes(trip.classDay.date, firstClass.startMinutes);
      tally.mornings += 1;
      tally.dstDayMornings += isDstDay(startsAt) ? 1 : 0;
      if (!readsOnClock(startsAt, firstClass.startMinutes)) {
        problems.push(
          `${firstClass.name} is at ${clock(startsAt)}, not ${firstClass.startMinutes} minutes after midnight${at}`,
        );
      }
      if (startsAt <= now) {
        problems.push(`morning plan for a class that already started at ${clock(startsAt)}${at}`);
      }
      const leaveAt = walkingLeaveTime(startsAt, week.walkMinutes, week.bufferMinutes);
      const { wakeAt } = planMorning(leaveAt, startsAt, week.prepMinutes);
      const arriveBy = arriveByTime(startsAt, week.bufferMinutes);
      const totalMinutes = (startsAt.getTime() - wakeAt.getTime()) / MS_PER_MINUTE;
      const wanted = week.prepMinutes + week.walkMinutes + week.bufferMinutes;
      if (!(wakeAt < leaveAt && leaveAt < arriveBy && arriveBy <= startsAt)) {
        problems.push(`wake ${clock(wakeAt)}, leave ${clock(leaveAt)}, class ${clock(startsAt)}`);
      }
      // Real minutes, not clock minutes: on a daylight-saving night these differ by an hour.
      if (totalMinutes !== wanted) {
        problems.push(
          `wake-up is ${totalMinutes} real minutes before class, not ${wanted} (class ${clock(startsAt)})`,
        );
      }
    }
  }
}

function checkReminders(week: Week, problems: Problems): void {
  for (const now of week.moments) {
    const classDay = findNextClassDay(week.classes, now);
    if (classDay === null) {
      continue;
    }
    const ids = new Set<string>();
    for (const leg of upcomingLegs(classDay, HOME, now)) {
      if (leg.classStartsAt <= now) {
        problems.push(`a trip to a class that started at ${clock(leg.classStartsAt)}`);
      }
      if (!readsOnClock(leg.classStartsAt, leg.meeting.startMinutes)) {
        problems.push(`reminders for ${leg.meeting.name} plan for ${clock(leg.classStartsAt)}`);
      }
      const route: CommuteRoute = {
        minutes: week.walkMinutes,
        start: HOME,
        end: HOME,
        segments: [],
        rides: [],
        walkToFirstStopMinutes: 0,
        options: [],
      };
      const reminders = remindersForLeg(leg, 'walk', route, week.bufferMinutes, now);
      const latestLeave = walkingLeaveTime(leg.classStartsAt, week.walkMinutes, week.bufferMinutes);
      for (const reminder of reminders) {
        if (reminder.at <= now) {
          problems.push(`"${reminder.title}" at ${clock(reminder.at)} is already past`);
        }
        if (reminder.at > latestLeave) {
          problems.push(`"${reminder.title}" at ${clock(reminder.at)} is too late to make class`);
        }
        if (ids.has(reminder.id)) {
          problems.push(`two reminders share the id ${reminder.id}`);
        }
        ids.add(reminder.id);
        tally.reminders += 1;
      }
      const [headsUp, leaveNow] = reminders;
      if (reminders.length === 2) {
        const gap = (leaveNow.at.getTime() - headsUp.at.getTime()) / MS_PER_MINUTE;
        if (gap !== HEADS_UP_MINUTES) {
          problems.push(
            `the heads-up comes ${gap} min before "Leave now", not ${HEADS_UP_MINUTES}`,
          );
        }
      }
    }
  }
}

/**
 * With semester dates: no trip, reminder, or busy hour for a class on a day it doesn't meet, and
 * a trip whenever some class still meets in the next three weeks.
 */
function checkDaysOff(week: Week, problems: Problems): void {
  const { semester, classes } = week;
  if (semester === undefined) {
    return;
  }
  for (const now of week.moments) {
    const at = ` (now ${clock(now)})`;
    const trip = chooseTrip(classes, now, [], semester);
    if (trip.kind !== 'none') {
      for (const meeting of trip.classDay.classes) {
        if (!meetsSlowly(meeting, trip.classDay.date, semester)) {
          problems.push(
            `a trip to ${meeting.name} on ${key(trip.classDay.date)}, a day it doesn't meet${at}`,
          );
        }
      }
    }
    const stillMeets = Array.from({ length: 22 }, (_, offset) =>
      addDays(startOfDay(now), offset),
    ).some((day) =>
      classes.some(
        (meeting) =>
          meetsSlowly(meeting, day, semester) && atMinutes(day, meeting.startMinutes) > now,
      ),
    );
    if (trip.kind === 'none' && stillMeets) {
      problems.push(`no trip planned, but a class still meets in the next three weeks${at}`);
    }
    const classDay = findNextClassDay(classes, now, [], semester);
    for (const leg of classDay === null ? [] : upcomingLegs(classDay, HOME, now)) {
      if (!meetsSlowly(leg.meeting, leg.classStartsAt, semester)) {
        problems.push(`a leave reminder for ${leg.meeting.name} on ${key(leg.classStartsAt)}${at}`);
      }
      tally.daysOffReminders += 1;
    }
    const expectedBusy = Array.from({ length: 10 }, (_, offset) =>
      addDays(startOfDay(now), offset),
    ).flatMap((day) => classes.filter((meeting) => meetsSlowly(meeting, day, semester))).length;
    const busy = classBusyTimes(classes, now, 9, semester).length;
    if (busy !== expectedBusy) {
      problems.push(`${busy} class hours marked busy, but only ${expectedBusy} classes meet${at}`);
    }
  }
}

describe('simulated weeks', () => {
  const random = makeRandom(SEED);
  let weeks: Week[] = [];

  // Champaign's clock comes from jest.global-setup.js, set before any test file starts.
  beforeAll(() => {
    weeks = Array.from({ length: WEEKS }, (_, number) => makeWeek(number, random));
  });

  /** Runs a check over every week and lists the first few broken rules with their week. */
  function expectNoProblems(check: (week: Week, problems: Problems) => void): void {
    const found: string[] = [];
    for (const week of weeks) {
      const problems: Problems = [];
      check(week, problems);
      found.push(...problems.map((problem) => `week ${week.number} (seed ${SEED}): ${problem}`));
    }
    expect(found.slice(0, 10)).toEqual([]);
  }

  it('runs in Champaign time, over daylight-saving weeks too', () => {
    expect(new Date(2026, 10, 1, 12).getTimezoneOffset()).toBe(360);
    expect(new Date(2026, 9, 31, 12).getTimezoneOffset()).toBe(300);
    expect(weeks.filter((week) => week.number % 3 === 0).length).toBeGreaterThan(100);
  });

  it('plans homework only in free time, in study hours, and before it’s due', () => {
    expectNoProblems(checkHomework);
  });

  it('always plans the trip to the next class, waking up and leaving in time', () => {
    expectNoProblems(checkTripsAndMornings);
  });

  it('sends leave reminders before each trip, in order, never in the past', () => {
    expectNoProblems(checkReminders);
  });

  it('never plans a class trip, reminder, or busy hour on a day off or a cancelled day', () => {
    expectNoProblems(checkDaysOff);
    expect(weeks.filter((week) => week.semester !== undefined).length).toBe(WEEKS / 2);
    expect(tally.daysOffReminders).toBeGreaterThan(500);
  });

  it('really planned homework, mornings, and reminders, daylight-saving days included', () => {
    expect(tally.sessions).toBeGreaterThan(500);
    expect(tally.dstDaySessions).toBeGreaterThan(10);
    expect(tally.mornings).toBeGreaterThan(1000);
    expect(tally.dstDayMornings).toBeGreaterThan(10);
    expect(tally.reminders).toBeGreaterThan(1000);
  });
});
