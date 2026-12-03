/**
 * One study plan across all finals: finals get 10 days, midterms keep 7, no day goes over its cap
 * (4 h, or 2 h on a day with a final), nothing lands on a class, exam, or calendar event, and the
 * soonest final wins when time is short.
 */
import {
  type BusyTime,
  DAILY_CAP_MINUTES,
  FINAL_DAY_CAP_MINUTES,
  type PlannedTodo,
  planHomework,
} from '@/lib/homework-plan';
import type { ClassMeeting } from '@/lib/schedule';
import { FALL_2026 } from '@/lib/semester';
import type { TodoItem } from '@/lib/todos';

const dec = (day: number, hours = 0, minutes = 0) => new Date(2026, 11, day, hours, minutes);
const cs124: ClassMeeting = {
  id: 'cs',
  name: 'CS 124',
  building: 'Foellinger Auditorium',
  days: [1, 3, 5],
  startMinutes: 9 * 60,
  endMinutes: 9 * 60 + 50,
};

function final(id: string, start: Date, guessMinutes = 600): TodoItem {
  return {
    id,
    title: `${id} Final`,
    dueAt: start.toISOString(),
    done: false,
    createdAt: dec(1).toISOString(),
    kind: 'exam',
    location: 'Lincoln Hall',
    endsAt: new Date(start.getTime() + 3 * 3_600_000).toISOString(),
    guessMinutes,
  };
}
const finals = [
  final('CS 124', dec(11, 8)),
  final('MATH 241', dec(14, 19)),
  final('PHYS 211', dec(15, 13, 30)),
  final('RHET 105', dec(17, 8)),
];
const minutes = (b: BusyTime) => (b.end.getTime() - b.start.getTime()) / 60_000;
const plan = (todos: TodoItem[], now: Date, calendarBusy: BusyTime[] = []) =>
  planHomework({ todos, classes: [cs124], calendarBusy, now, semester: FALL_2026 });

function minutesPerDay(planned: PlannedTodo[]): Map<number, number> {
  const perDay = new Map<number, number>();
  for (const session of planned.flatMap((p) => p.sessions)) {
    perDay.set(
      session.start.getDate(),
      (perDay.get(session.start.getDate()) ?? 0) + minutes(session),
    );
  }
  return perDay;
}

it('plans all four finals from Dec 7, under the cap, and off classes and exams', () => {
  const planned = plan(finals, dec(7, 8));
  expect(planned.map((p) => p.todo.id)).toEqual(['CS 124', 'MATH 241', 'PHYS 211', 'RHET 105']);
  expect(planned.every((p) => p.sessions.length > 0)).toBe(true);
  for (const [day, used] of minutesPerDay(planned)) {
    expect(used).toBeLessThanOrEqual(
      [11, 14, 15, 17].includes(day) ? FINAL_DAY_CAP_MINUTES : DAILY_CAP_MINUTES,
    );
  }
  const taken = [
    ...finals.map((f) => ({ start: new Date(f.dueAt!), end: new Date(f.endsAt!) })),
    { start: dec(7, 9), end: dec(7, 9, 50) }, // Monday's CS 124 lecture
    { start: dec(9, 9), end: dec(9, 9, 50) }, // Wednesday's, the last class day
  ];
  for (const session of planned.flatMap((p) => p.sessions)) {
    expect(taken.some((t) => session.start < t.end && session.end > t.start)).toBe(false);
  }
});

it('gives the soonest final the time when time is short', () => {
  const big = finals.map((f) => ({ ...f, guessMinutes: 1200 }));
  const planned = plan(big, dec(7, 8));
  // Dec 7–10 all go to CS 124's final on Dec 11; what still doesn't fit is reported.
  const early = planned.flatMap((p) =>
    p.sessions.map((s) => ({ id: p.todo.id, day: s.start.getDate() })),
  );
  expect(early.filter((s) => s.day <= 10).every((s) => s.id === 'CS 124')).toBe(true);
  expect(planned[0].unplannedMinutes).toBeGreaterThan(0);
  // The card says why: the days before were full, not that there was no free time at all.
  expect(planned[0].limitedByCap).toBe(true);
  expect(plan(finals, dec(7, 8)).every((p) => !p.limitedByCap || p.unplannedMinutes > 0)).toBe(
    true,
  );
});

it('starts a final 10 days out, but a midterm only 7', () => {
  const midterm: TodoItem = { ...final('STAT 200', dec(9, 19)), title: 'STAT 200 Midterm' };
  const ids = plan([...finals, midterm], dec(1, 8)).map((p) => p.todo.id);
  expect(ids).toEqual(['CS 124']); // Dec 11 is 10 days out; Dec 9's midterm is 8
});

it('stays out of a class and a calendar event more than a week out', () => {
  const planned = plan([final('CS 124', dec(11, 8))], dec(1, 8), [
    { start: dec(10, 9), end: dec(10, 22) },
  ]);
  const sessions = planned[0].sessions;
  expect(sessions.some((s) => s.start.getDate() === 10)).toBe(false);
  // Wednesday Dec 9 is 8 days out: the 9:00 lecture still blocks the morning.
  const dec9 = sessions.filter((s) => s.start.getDate() === 9);
  expect(dec9.every((s) => s.start >= dec(9, 10, 5))).toBe(true);
});
