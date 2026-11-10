import {
  eveningHeadsUp,
  type FirstTrip,
  morningBriefing,
  nextEveningAt,
} from '@/lib/day-summaries';
import type { TodoItem } from '@/lib/todos';

// Sunday, October 25, 2026; "tomorrow" is Monday the 26th.
const at = (day: number, hours: number, minutes = 0) => new Date(2026, 9, day, hours, minutes);
const evening = at(25, 21);

function todo(title: string, due: Date, extra: Partial<TodoItem> = {}): TodoItem {
  return {
    id: title,
    title,
    dueAt: due.toISOString(),
    done: false,
    createdAt: at(20, 9).toISOString(),
    ...extra,
  };
}

const trip: FirstTrip = {
  className: 'CS 124 Lecture',
  startsAt: at(26, 10),
  wakeAt: at(26, 8, 10),
  leaveAt: at(26, 8, 52),
  weather: {
    kind: 'rain',
    label: 'Rain (70%) at 9 AM',
    extraWalkMinutes: 3,
    inWords: 'in the rain',
  },
};

describe('nextEveningAt', () => {
  it('is tonight if that time is still ahead, else tomorrow night', () => {
    expect(nextEveningAt(at(25, 20), 21 * 60)).toEqual(at(25, 21));
    expect(nextEveningAt(at(25, 21, 30), 21 * 60)).toEqual(at(26, 21));
  });
});

describe('eveningHeadsUp', () => {
  it("sums up tomorrow's first class, wake-up, what's due, and the weather", () => {
    const todos = [
      todo('HW 9', at(26, 23, 59)),
      todo('MP4', at(26, 23, 59)),
      todo('Finished', at(26, 12), { done: true }),
      todo('Later', at(27, 23, 59)),
    ];
    expect(eveningHeadsUp({ eveningAt: evening, todos, trip })).toEqual({
      id: 'leave-evening-2026-10-26',
      at: evening,
      title: 'Tomorrow: CS 124 Lecture at 10:00 AM',
      body: 'Wake up at 8:10 AM to leave by 8:52 AM. Due: HW 9 and MP4. Rain (70%) at 9 AM.',
    });
  });

  it('still comes with no class when something is due or there is an exam', () => {
    expect(
      eveningHeadsUp({ eveningAt: evening, todos: [todo('HW 9', at(26, 23, 59))], trip: null }),
    ).toMatchObject({ title: 'Tomorrow', body: 'Due: HW 9.' });
    expect(
      eveningHeadsUp({
        eveningAt: evening,
        todos: [todo('Midterm 2', at(26, 19), { kind: 'exam' })],
        trip: null,
      })?.title,
    ).toBe('Tomorrow: Midterm 2 at 7:00 PM');
  });

  it("doesn't repeat an exam that is tomorrow's first trip", () => {
    const exam = todo('Midterm 2', at(26, 9), { kind: 'exam' });
    const examTrip = { ...trip, className: 'Midterm 2', startsAt: at(26, 9), weather: null };
    expect(eveningHeadsUp({ eveningAt: evening, todos: [exam], trip: examTrip })).toMatchObject({
      title: 'Tomorrow: Midterm 2 at 9:00 AM',
      body: 'Wake up at 8:10 AM to leave by 8:52 AM.',
    });
  });

  it('stays quiet when tomorrow is empty, and ignores a trip on another day', () => {
    const tuesdayTrip = { ...trip, startsAt: at(27, 10) };
    expect(eveningHeadsUp({ eveningAt: evening, todos: [], trip: tuesdayTrip })).toBeNull();
  });

  it('names three deadlines and counts the rest', () => {
    const todos = ['A', 'B', 'C', 'D', 'E'].map((title) => todo(title, at(26, 23, 59)));
    expect(eveningHeadsUp({ eveningAt: evening, todos, trip: null })?.body).toBe(
      'Due: A, B, C, and 2 more.',
    );
  });
});

describe('morningBriefing', () => {
  it("comes at the wake-up time with when to leave, today's exam, what's due, and the weather", () => {
    const todos = [
      todo('HW 9', at(26, 23, 59)),
      todo('Midterm 2', at(26, 19), { kind: 'exam' }),
      todo('Tomorrow thing', at(27, 12)),
    ];
    expect(morningBriefing({ todos, trip })).toEqual({
      id: 'leave-morning-2026-10-26',
      at: at(26, 8, 10),
      title: 'Good morning: leave by 8:52 AM for CS 124 Lecture',
      body: 'CS 124 Lecture starts at 10:00 AM. Exam: Midterm 2 at 7:00 PM. Due today: HW 9. Rain (70%) at 9 AM.',
    });
  });

  it('is skipped when the trip has no wake-up time', () => {
    expect(
      morningBriefing({ todos: [], trip: { ...trip, wakeAt: null, leaveAt: null } }),
    ).toBeNull();
  });

  it('ends with favorites on the menu that day', () => {
    const briefing = morningBriefing({
      todos: [],
      trip,
      favorites: ['Chicken tenders at Ikenberry for dinner'],
    });
    expect(briefing?.body).toMatch(/Favorites: Chicken tenders at Ikenberry for dinner\.$/);
  });
});
