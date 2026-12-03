/**
 * "Add all to Calendar": untick a session and only the rest are added; Undo takes exactly those
 * back out; sessions already in the calendar are never offered again; and the Plan card shows the
 * finals summary with the Add all button.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, screen } from '@testing-library/react-native';

import { AddAllSheet, suggestedRows } from '@/components/add-all-sheet';
import { HomeworkPlanCard } from '@/components/homework-plan-card';
import { planHomework, type PlannedTodo } from '@/lib/homework-plan';
import { addEventToPhoneCalendar, deleteCalendarEvent } from '@/lib/phone-calendar';
import { addDays, atMinutes, startOfDay } from '@/lib/schedule';
import { loadTodos, saveSampleMode, saveTodos, setSampleStorage } from '@/lib/storage';
import type { TodoItem } from '@/lib/todos';
import { renderWithStores } from '@/test-utils/render-with-stores';

jest.mock('@/lib/phone-calendar', () => {
  let next = 0;
  return {
    ...jest.requireActual('@/lib/phone-calendar'),
    phoneEvents: jest.fn(async () => []),
    addEventToPhoneCalendar: jest.fn(async () => {
      next += 1;
      return { calendarTitle: 'Calendar', eventId: `event-${next}` };
    }),
    deleteCalendarEvent: jest.fn(async () => undefined),
  };
});

const now = atMinutes(startOfDay(new Date()), 8 * 60);
const day = (offset: number, hours: number) =>
  atMinutes(addDays(startOfDay(now), offset), hours * 60);

function exam(id: string, title: string, start: Date): TodoItem {
  return {
    id,
    title,
    dueAt: start.toISOString(),
    done: false,
    createdAt: now.toISOString(),
    kind: 'exam',
    location: 'Lincoln Hall',
    endsAt: new Date(start.getTime() + 3 * 3_600_000).toISOString(),
    guessMinutes: 600,
  };
}
const final = exam('final', 'MATH 241 Final', day(4, 8));
const essay: TodoItem = {
  id: 'essay',
  title: 'Essay 3',
  dueAt: day(2, 23).toISOString(),
  done: false,
  createdAt: now.toISOString(),
  guessMinutes: 60,
};
const plan: PlannedTodo[] = [
  {
    todo: final,
    estimate: { minutes: 600, kind: 'exam', basis: 'guess', samples: 0 },
    status: 'suggested',
    sessions: [
      { start: day(1, 9), end: day(1, 11) },
      { start: day(2, 9), end: day(2, 11) },
    ],
    unplannedMinutes: 0,
    limitedByCap: false,
  },
  {
    todo: essay,
    estimate: { minutes: 60, kind: 'essay', basis: 'guess', samples: 0 },
    status: 'suggested',
    sessions: [{ start: day(1, 14), end: day(1, 15) }],
    unplannedMinutes: 0,
    limitedByCap: false,
  },
];

beforeEach(async () => {
  setSampleStorage(false);
  await AsyncStorage.clear();
  jest.clearAllMocks();
});

it('adds only the ticked sessions, then Undo takes exactly those back out', async () => {
  await saveTodos([final, essay]);
  await renderWithStores(<AddAllSheet visible plan={plan} now={now} onClose={() => undefined} />);
  const boxes = await screen.findAllByRole('checkbox');
  expect(boxes).toHaveLength(3);
  // Sessions are listed soonest first: final part 1, the essay, then final part 2. Untick the essay.
  await fireEvent.press(boxes[1]);
  await fireEvent.press(screen.getByText('Add 2 to Calendar'));
  expect(await screen.findByText('Added 2 sessions to Calendar.')).toBeTruthy();
  expect(addEventToPhoneCalendar).toHaveBeenCalledTimes(2);
  const saved = await loadTodos();
  expect(saved.find((t) => t.id === 'final')?.studyBlocks).toHaveLength(2);
  expect(saved.find((t) => t.id === 'essay')?.studyBlocks ?? []).toHaveLength(0);

  await fireEvent.press(screen.getByText('Undo'));
  expect(await screen.findByText('Took them back out of your calendar.')).toBeTruthy();
  expect((deleteCalendarEvent as jest.Mock).mock.calls.map(([id]) => id).sort()).toEqual(
    (await Promise.all((addEventToPhoneCalendar as jest.Mock).mock.results.map((r) => r.value)))
      .map((added: { eventId: string }) => added.eventId)
      .sort(),
  );
  expect((await loadTodos()).find((t) => t.id === 'final')?.studyBlocks).toEqual([]);
});

it('never offers sessions already in the calendar, so Add all twice adds nothing new', () => {
  const added: TodoItem = {
    ...final,
    studyBlocks: [{ start: day(1, 9).toISOString(), end: day(1, 11).toISOString(), eventId: 'e1' }],
  };
  const planned = planHomework({ todos: [added, essay], classes: [], calendarBusy: [], now });
  const rows = suggestedRows(planned);
  expect(rows.length).toBeGreaterThan(0);
  expect(rows.every((row) => row.planned.todo.id === 'essay')).toBe(true);
  const allAdded = planHomework({
    todos: [
      added,
      {
        ...essay,
        studyBlocks: [{ start: day(1, 14).toISOString(), end: day(1, 15).toISOString() }],
      },
    ],
    classes: [],
    calendarBusy: [],
    now,
  });
  expect(suggestedRows(allAdded)).toEqual([]);
});

it('shows the finals summary and Add all on the Plan card', async () => {
  setSampleStorage(false);
  await saveSampleMode(true);
  const finals = [final, exam('phys', 'PHYS 211 Final', day(6, 19))];
  await renderWithStores(<HomeworkPlanCard todos={finals} />);
  expect(await screen.findByText(/^Finals: 2 · .+ planned/)).toBeTruthy();
  expect(screen.getByText('Add all to Calendar')).toBeTruthy();
  expect(screen.getByText(/finals in the next 10 days, fitted into your free time/)).toBeTruthy();
});
