import { isMissedSession, planSessionMoves } from '@/lib/missed-sessions';
import type { ClassMeeting } from '@/lib/schedule';
import type { TodoItem } from '@/lib/todos';

// Monday, October 26, 2026, 5:00 PM.
const at = (hours: number, minutes = 0, day = 26) => new Date(2026, 9, day, hours, minutes);
const now = at(17);
const iso = (date: Date) => date.toISOString();

/** An evening class, 6:00–6:50 PM on Mondays. */
const evening: ClassMeeting = {
  id: 'chem',
  name: 'CHEM 102 Lab',
  building: 'Noyes Laboratory',
  days: [1],
  startMinutes: 18 * 60,
  endMinutes: 18 * 60 + 50,
};

/** MP4 with a 2-hour session this afternoon (2–4 PM) that has already passed. */
function mp4(extra: Partial<TodoItem> = {}): TodoItem {
  return {
    id: 'mp4',
    title: 'MP4',
    dueAt: iso(at(23, 59, 27)),
    done: false,
    createdAt: iso(at(9, 0, 20)),
    studyBlocks: [{ start: iso(at(14)), end: iso(at(16)), eventId: 'event-1' }],
    ...extra,
  };
}

describe('isMissedSession', () => {
  const session = mp4().studyBlocks?.[0] ?? { start: '', end: '' };

  it('counts a past session with no timer and unfinished work as missed', () => {
    expect(isMissedSession(mp4(), session, now)).toBe(true);
  });

  it('does not count sessions you timed, finished work, kept ones, or ones still to come', () => {
    const timed = mp4({ workSessions: [{ start: iso(at(14, 10)), end: iso(at(15, 30)) }] });
    expect(isMissedSession(timed, session, now)).toBe(false);
    expect(isMissedSession(mp4({ done: true }), session, now)).toBe(false);
    expect(isMissedSession(mp4(), { ...session, stayPut: true }, now)).toBe(false);
    expect(isMissedSession(mp4(), session, at(15))).toBe(false);
  });

  it('leaves it alone once the deadline has passed', () => {
    expect(isMissedSession(mp4({ dueAt: iso(at(16, 30)) }), session, now)).toBe(false);
  });
});

describe('planSessionMoves', () => {
  it('moves a missed session to the next gap long enough, around class', () => {
    // 5:00–5:45 is too short before the 6 PM lab; after it (plus a break), 7:15–9:15 fits.
    const [move] = planSessionMoves({ todos: [mp4()], classes: [evening], calendarBusy: [], now });
    expect([move.from, move.to]).toEqual([
      { start: at(14), end: at(16) },
      { start: at(19, 15), end: at(21, 15) },
    ]);
  });

  it('gives no new time when nothing fits before the deadline', () => {
    const dueTonight = mp4({ dueAt: iso(at(20)) });
    const [move] = planSessionMoves({
      todos: [dueTonight],
      classes: [evening],
      calendarBusy: [],
      now,
    });
    expect(move.to).toBeNull();
  });

  it('keeps moved sessions from landing on each other or on calendar events', () => {
    const twoMissed = mp4({
      studyBlocks: [
        { start: iso(at(10)), end: iso(at(11)) },
        { start: iso(at(14)), end: iso(at(16)) },
      ],
    });
    const club = { start: at(19), end: at(20) };
    const moves = planSessionMoves({
      todos: [twoMissed],
      classes: [evening],
      calendarBusy: [club],
      now,
    });
    expect(moves.map((move) => move.to)).toEqual([
      { start: at(20, 15), end: at(21, 15) },
      { start: at(9, 0, 27), end: at(11, 0, 27) },
    ]);
  });
});
