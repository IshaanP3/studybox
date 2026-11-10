import { planHomework } from '@/lib/homework-plan';
import { elapsedMinutes, formatElapsed, isActiveTimer, remainingMinutes } from '@/lib/study-timer';
import type { TodoItem } from '@/lib/todos';

// Monday, October 26, 2026, 2:00 PM.
const now = new Date(2026, 9, 26, 14, 0);
const startedAgo = (seconds: number) => ({
  startedAt: new Date(now.getTime() - seconds * 1000).toISOString(),
});

describe('formatElapsed and elapsedMinutes', () => {
  it('shows minutes and seconds, then hours', () => {
    expect(formatElapsed(startedAgo(245), now)).toBe('4:05');
    expect(formatElapsed(startedAgo(3725), now)).toBe('1:02:05');
    expect(formatElapsed(startedAgo(-30), now)).toBe('0:00');
  });

  it('rounds to whole minutes for logging', () => {
    expect([elapsedMinutes(startedAgo(20), now), elapsedMinutes(startedAgo(2550), now)]).toEqual([
      0, 43,
    ]);
  });
});

describe('isActiveTimer', () => {
  it('accepts a saved timer and rejects a broken one', () => {
    const timer = {
      todoId: 'mp4',
      title: 'MP4',
      startedAt: now.toISOString(),
      plannedMinutes: 120,
    };
    expect(isActiveTimer(timer)).toBe(true);
    expect(isActiveTimer({ ...timer, plannedMinutes: null })).toBe(true);
    expect(isActiveTimer({ ...timer, startedAt: 'yesterday' })).toBe(false);
  });
});

describe('remainingMinutes', () => {
  it('takes worked time off, keeping at least half an hour while unfinished', () => {
    expect([
      remainingMinutes(180, 0),
      remainingMinutes(180, 120),
      remainingMinutes(180, 200),
    ]).toEqual([180, 60, 30]);
  });
});

describe('planHomework with timed work', () => {
  it('only plans what is left after the timer', () => {
    const mp4: TodoItem = {
      id: 'mp4',
      title: 'MP4',
      dueAt: new Date(2026, 9, 27, 23, 59).toISOString(),
      done: false,
      createdAt: now.toISOString(),
      guessMinutes: 180,
      minutesWorked: 120,
    };
    const [planned] = planHomework({ todos: [mp4], classes: [], calendarBusy: [], now });
    const minutes = planned.sessions.map(
      (session) => (session.end.getTime() - session.start.getTime()) / 60_000,
    );
    expect(minutes).toEqual([60]);
  });
});
