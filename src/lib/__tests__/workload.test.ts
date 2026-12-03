import { formatShortDuration } from '@/lib/format';
import type { TodoItem } from '@/lib/todos';
import { crunchDay, loadLevel, weekWorkload } from '@/lib/workload';

// Monday, October 26, 2026, noon.
const now = new Date(2026, 9, 26, 12, 0);

function todo(id: string, dueAt: Date, guessMinutes: number, extra: Partial<TodoItem> = {}) {
  const item: TodoItem = {
    id,
    title: id,
    dueAt: dueAt.toISOString(),
    done: false,
    createdAt: now.toISOString(),
    guessMinutes,
    ...extra,
  };
  return item;
}

const todos = [
  todo('Reading 6', new Date(2026, 9, 27, 23, 59), 45),
  todo('Midterm 1', new Date(2026, 9, 28, 19), 300, { kind: 'exam' }),
  todo('MP4', new Date(2026, 9, 29, 23, 59), 180),
  todo('HW 8', new Date(2026, 9, 29, 21), 120),
  todo('Finished', new Date(2026, 9, 29, 12), 240, { done: true }),
  todo('Deleted', new Date(2026, 9, 29, 12), 240, { dismissed: true }),
  todo('Yesterday', new Date(2026, 9, 25, 23, 59), 120),
  todo('Next week', new Date(2026, 10, 2, 23, 59), 120),
];

describe('weekWorkload', () => {
  const days = weekWorkload(todos, now);

  it('adds up the estimated time due on each of the next 7 days', () => {
    expect(days.map((day) => day.date.getDate())).toEqual([26, 27, 28, 29, 30, 31, 1]);
    expect(days.map((day) => day.minutes)).toEqual([0, 45, 300, 300, 0, 0, 0]);
  });

  it('lists what is due each day, soonest first, without finished or deleted work', () => {
    expect(days[3].items.map(({ todo: item, minutes }) => [item.id, minutes])).toEqual([
      ['HW 8', 120],
      ['MP4', 180],
    ]);
  });

  it('marks how heavy each day is and finds the crunch', () => {
    expect(days.map((day) => day.level)).toEqual([
      'free',
      'light',
      'heavy',
      'heavy',
      'free',
      'free',
      'free',
    ]);
    // Wednesday and Thursday tie; the earlier one is the crunch to warn about.
    expect(crunchDay(days)?.date.getDate()).toBe(28);
  });

  it('doesn’t count a final’s study time on the final’s day (it’s planned over the days before)', () => {
    const final = todo('MATH 241 Final', new Date(2026, 9, 30, 8), 900, { kind: 'exam' });
    const withFinal = weekWorkload([...todos, final], now);
    expect(withFinal[4].minutes).toBe(0);
    expect(withFinal[4].items.map(({ todo: item }) => item.id)).toEqual(['MATH 241 Final']);
    expect(crunchDay(withFinal)?.date.getDate()).toBe(28); // still the midterm's day
  });

  it('has no crunch in a light week', () => {
    expect(crunchDay(weekWorkload(todos.slice(0, 1), now))).toBeUndefined();
  });
});

describe('loadLevel', () => {
  it('calls 2 hours busy and 4 hours heavy', () => {
    expect([0, 119, 120, 239, 240].map(loadLevel)).toEqual([
      'free',
      'light',
      'busy',
      'busy',
      'heavy',
    ]);
  });
});

describe('formatShortDuration', () => {
  it('fits under a chart bar', () => {
    expect([45, 180, 150, 165].map(formatShortDuration)).toEqual(['45m', '3h', '2.5h', '3h']);
  });
});
