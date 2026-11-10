import {
  examEvents,
  examToLog,
  groupTodos,
  removeDuplicateTodos,
  type TodoItem,
} from '@/lib/todos';

// Thursday, October 8, 2026, 9 PM.
const now = new Date(2026, 9, 8, 21, 0);

function todo(id: string, dueAt: Date | null, done = false): TodoItem {
  return {
    id,
    title: id,
    dueAt: dueAt?.toISOString() ?? null,
    done,
    createdAt: new Date(2026, 9, 1).toISOString(),
  };
}

describe('groupTodos', () => {
  it('groups unfinished items by when they are due, soonest first', () => {
    const sections = groupTodos(
      [
        todo('no-date', null),
        todo('later', new Date(2026, 9, 30, 23, 59)),
        todo('tonight', new Date(2026, 9, 8, 23, 59)),
        todo('missed', new Date(2026, 9, 8, 17, 0)),
        todo('friday', new Date(2026, 9, 9, 23, 59)),
        todo('monday', new Date(2026, 9, 12, 9, 0)),
        todo('finished', new Date(2026, 9, 9), true),
      ],
      now,
    );
    expect(
      sections.map((section) => [section.title, section.items.map((item) => item.id)]),
    ).toEqual([
      ['Overdue', ['missed']],
      ['Today', ['tonight']],
      ['Tomorrow', ['friday']],
      ['This week', ['monday']],
      ['Later', ['later']],
      ['No due date', ['no-date']],
    ]);
  });

  it('returns no sections when everything is done', () => {
    expect(groupTodos([todo('finished', null, true)], now)).toEqual([]);
  });
});

describe('examEvents', () => {
  it('turns upcoming exams with a place into events to plan for, and skips the rest', () => {
    const exam = {
      ...todo('mt', new Date(2026, 9, 20, 19, 0)),
      title: 'CS 124 Midterm',
      kind: 'exam' as const,
      location: 'Foellinger Auditorium',
      endsAt: new Date(2026, 9, 20, 21, 0).toISOString(),
    };
    const events = examEvents([
      exam,
      { ...exam, id: 'done', done: true },
      { ...exam, id: 'nowhere', location: '' },
      todo('homework', new Date(2026, 9, 20)),
    ]);
    expect(events).toEqual([
      {
        id: 'mt',
        name: 'CS 124 Midterm',
        building: 'Foellinger Auditorium',
        start: new Date(2026, 9, 20, 19, 0),
        end: new Date(2026, 9, 20, 21, 0),
      },
    ]);
  });
});

describe('removeDuplicateTodos', () => {
  it('keeps the first of to-dos with the same title and due time', () => {
    const friday = new Date(2026, 9, 9, 23, 59);
    const list = [
      todo('a', friday),
      { ...todo('b', friday), title: 'A' },
      todo('a', new Date(2026, 9, 10)),
    ];
    expect(removeDuplicateTodos(list).map((item) => item.id)).toEqual(['a', 'a']);
  });
});

describe('examToLog', () => {
  const exam = (id: string, start: Date, extra: Partial<TodoItem> = {}): TodoItem => ({
    ...todo(id, start),
    kind: 'exam',
    endsAt: new Date(start.getTime() + 2 * 60 * 60 * 1000).toISOString(),
    ...extra,
  });

  it('asks about an exam that ended in the last few days and is not checked off', () => {
    const yesterday = exam('Midterm 1', new Date(2026, 9, 7, 19));
    expect(examToLog([yesterday], now)?.id).toBe('Midterm 1');
  });

  it('does not ask about finished, long-past, or upcoming exams', () => {
    expect(
      examToLog(
        [
          exam('Logged', new Date(2026, 9, 7, 19), { done: true }),
          exam('Last week', new Date(2026, 9, 1, 19)),
          exam('Tomorrow', new Date(2026, 9, 9, 19)),
          exam('Still going', new Date(2026, 9, 8, 20)),
        ],
        now,
      ),
    ).toBeUndefined();
  });
});
