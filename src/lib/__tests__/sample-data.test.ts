import { planHomework } from '@/lib/homework-plan';
import { sampleWeek } from '@/lib/sample-data';
import { chooseTrip } from '@/lib/schedule';
import {
  loadPlannerData,
  loadTodos,
  saveClasses,
  saveTodos,
  setSampleStorage,
} from '@/lib/storage';
import { examEvents, isTodoItem, type TodoItem } from '@/lib/todos';
import { crunchDay, weekWorkload } from '@/lib/workload';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// Sunday, October 25, 2026, 8 PM.
const now = new Date(2026, 9, 25, 20, 0);

describe('sampleWeek', () => {
  const week = sampleWeek(now);

  it('gives the Day tab a trip and an exam to plan', () => {
    expect(chooseTrip(week.classes, now, examEvents(week.todos)).kind).not.toBe('none');
    expect(examEvents(week.todos).map((exam) => exam.name)).toEqual(['Midterm 2']);
    expect(week.settings.homePlace).not.toBeNull();
  });

  it('gives To-Do work due this week, a plan for it, a crunch day, and a finished MP', () => {
    expect(week.todos.every(isTodoItem)).toBe(true);
    const plan = planHomework({ todos: week.todos, classes: week.classes, calendarBusy: [], now });
    expect(plan.length).toBe(5);
    expect(plan.every((planned) => planned.sessions.length > 0)).toBe(true);
    expect(crunchDay(weekWorkload(week.todos, now))).toBeDefined();
    expect(week.todos.find((todo) => todo.done)?.minutesTaken).toBe(150);
  });
});

describe('sample storage', () => {
  afterEach(() => setSampleStorage(false));

  it('keeps the sample copy apart from real data', async () => {
    const real: TodoItem = {
      id: 'mine',
      title: 'My real MP',
      dueAt: null,
      done: false,
      createdAt: now.toISOString(),
    };
    await saveTodos([real]);
    await saveClasses([]);

    setSampleStorage(true);
    const week = sampleWeek(now);
    await saveTodos(week.todos);
    await saveClasses(week.classes);
    expect((await loadTodos()).length).toBe(week.todos.length);

    setSampleStorage(false);
    expect(await loadTodos()).toEqual([real]);
    expect((await loadPlannerData()).classes).toEqual([]);
  });
});
