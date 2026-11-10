import { formatTimeRange } from '@/lib/format';
import { type BusyTime, planHomework } from '@/lib/homework-plan';
import type { ClassMeeting } from '@/lib/schedule';
import type { TodoItem } from '@/lib/todos';

// Monday, October 26, 2026, 8:00 AM.
const now = new Date(2026, 9, 26, 8, 0);
const at = (day: number, hours: number, minutes = 0) => new Date(2026, 9, day, hours, minutes);

/** CS 124 lecture, Monday, Wednesday, and Friday 9:00–9:50 AM. */
const lecture: ClassMeeting = {
  id: 'cs124',
  name: 'CS 124',
  building: 'Foellinger Auditorium',
  days: [1, 3, 5],
  startMinutes: 9 * 60,
  endMinutes: 9 * 60 + 50,
};

function todo(id: string, dueAt: Date | null, extra: Partial<TodoItem> = {}): TodoItem {
  return {
    id,
    title: id,
    dueAt: dueAt?.toISOString() ?? null,
    done: false,
    createdAt: now.toISOString(),
    // A 2-hour guess unless a test says otherwise, so each item is one session.
    guessMinutes: 120,
    ...extra,
  };
}

function blocks(todos: TodoItem[], calendarBusy: BusyTime[] = [], from = now) {
  return planHomework({ todos, classes: [lecture], calendarBusy, now: from }).map((planned) => [
    planned.todo.id,
    planned.status,
    ...planned.sessions.flatMap((session) => [session.start, session.end]),
  ]);
}

describe('planHomework', () => {
  it('puts a 2-hour block in the first free time after class, before the deadline', () => {
    // Lecture ends 9:50; 15 minutes to get somewhere, rounded to the quarter hour.
    expect(blocks([todo('MP3', at(26, 23, 59))])).toEqual([
      ['MP3', 'suggested', at(26, 10, 15), at(26, 12, 15)],
    ]);
  });

  it("doesn't overlap events on the phone's calendar", () => {
    const lunchWithFriends = { start: at(26, 10), end: at(26, 14) };
    expect(blocks([todo('MP3', at(26, 23, 59))], [lunchWithFriends])).toEqual([
      ['MP3', 'suggested', at(26, 14, 15), at(26, 16, 15)],
    ]);
  });

  it('plans the soonest deadline first and never stacks two blocks', () => {
    expect(blocks([todo('Essay', at(28, 23, 59)), todo('MP3', at(26, 23, 59))])).toEqual([
      ['MP3', 'suggested', at(26, 10, 15), at(26, 12, 15)],
      ['Essay', 'suggested', at(26, 12, 30), at(26, 14, 30)],
    ]);
  });

  it('splits a 3-hour estimate into a 2-hour and a 1-hour session', () => {
    expect(blocks([todo('MP3', at(26, 23, 59), { guessMinutes: 180 })])).toEqual([
      ['MP3', 'suggested', at(26, 10, 15), at(26, 12, 15), at(26, 12, 30), at(26, 13, 30)],
    ]);
  });

  it('plans the sessions that fit and counts the time that does not', () => {
    // Due at 1:30 PM: only the 2-hour session fits after class.
    const [planned] = planHomework({
      todos: [todo('MP3', at(26, 13, 30), { guessMinutes: 240 })],
      classes: [lecture],
      calendarBusy: [],
      now,
    });
    expect([planned.sessions.length, planned.unplannedMinutes]).toEqual([1, 120]);
  });

  it('says so when no session fits before the deadline', () => {
    expect(blocks([todo('Quiz prep', at(26, 11))])).toEqual([['Quiz prep', 'no-time']]);
  });

  it('keeps study time between 9 AM and 10 PM', () => {
    // At 9 PM Monday, the next block is Tuesday morning (no class Tuesday).
    expect(blocks([todo('MP3', at(27, 23, 59))], [], at(26, 21))).toEqual([
      ['MP3', 'suggested', at(27, 9), at(27, 11)],
    ]);
  });

  it('keeps a block already added to the calendar and plans around it', () => {
    const added = todo('MP3', at(26, 23, 59), {
      studyBlocks: [{ start: at(26, 10, 15).toISOString(), end: at(26, 12, 15).toISOString() }],
    });
    expect(blocks([added, todo('Essay', at(28, 23, 59))])).toEqual([
      ['MP3', 'added', at(26, 10, 15), at(26, 12, 15)],
      ['Essay', 'suggested', at(26, 12, 30), at(26, 14, 30)],
    ]);
  });

  it('leaves out finished work, undated to-dos, and work due over a week out', () => {
    expect(
      blocks([
        todo('Done', at(26, 23, 59), { done: true }),
        todo('Someday', null),
        todo('Final project', at(30, 23, 59)),
        todo('Next month', new Date(2026, 10, 20)),
      ]),
    ).toEqual([['Final project', 'suggested', at(26, 10, 15), at(26, 12, 15)]]);
  });
});

describe('planHomework for exams', () => {
  // CS 124 Midterm 1, Sunday, November 1 at 7 PM, in Foellinger; 6 hours of studying.
  const midterm = todo('Midterm 1', new Date(2026, 10, 1, 19), {
    kind: 'exam',
    location: 'Foellinger Auditorium',
    endsAt: new Date(2026, 10, 1, 21).toISOString(),
    guessMinutes: 360,
  });
  const plan = (exam: TodoItem, calendarBusy: BusyTime[] = []) =>
    planHomework({ todos: [exam], classes: [lecture], calendarBusy, now })[0];
  const minutesOf = (session: { start: Date; end: Date }) =>
    (session.end.getTime() - session.start.getTime()) / 60_000;

  it('spreads studying over the week before, one session a day, heavier at the end', () => {
    const { sessions, unplannedMinutes } = plan(midterm);
    expect(sessions.map((session) => session.start.getDate())).toEqual([26, 27, 28, 29, 30, 31, 1]);
    // 6 hours over 7 days: 45 minutes a day, then more on the last two.
    expect(sessions.map(minutesOf)).toEqual([45, 45, 45, 45, 45, 75, 60]);
    expect(unplannedMinutes).toBe(0);
  });

  it('stops 2 hours before the exam and stays out of class time', () => {
    const { sessions } = plan(midterm);
    const lastEnd = sessions[sessions.length - 1].end;
    expect(lastEnd <= new Date(2026, 10, 1, 17)).toBe(true);
    const duringLecture = sessions.some(
      (session) =>
        [1, 3, 5].includes(session.start.getDay()) &&
        session.start.getHours() * 60 + session.start.getMinutes() < 10 * 60 &&
        session.end.getHours() >= 9,
    );
    expect(duringLecture).toBe(false);
  });

  it("moves a full day's share to the next day", () => {
    const busyTuesday = { start: at(27, 8), end: at(27, 23) };
    const { sessions, unplannedMinutes } = plan(midterm, [busyTuesday]);
    expect(sessions.some((session) => session.start.getDate() === 27)).toBe(false);
    expect(sessions.reduce((sum, session) => sum + minutesOf(session), 0)).toBe(360);
    expect(unplannedMinutes).toBe(0);
  });

  it('studies the day before for an exam early the next morning', () => {
    const quiz = todo('Quiz 4', at(27, 9), { kind: 'exam', guessMinutes: 120 });
    expect(plan(quiz).sessions).toEqual([{ start: at(26, 10, 15), end: at(26, 12, 15) }]);
  });
});

describe('formatTimeRange', () => {
  it('writes AM or PM once when both ends share it', () => {
    expect(formatTimeRange(at(26, 14), at(26, 16))).toBe('2:00–4:00 PM');
    expect(formatTimeRange(at(26, 11), at(26, 13))).toBe('11:00 AM–1:00 PM');
  });
});
