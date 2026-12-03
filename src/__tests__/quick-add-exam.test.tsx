/**
 * Finals on the + card: typing a final shows it as an exam with a summary line and saves it to
 * To-Do as an exam with its building (before, exams were dropped on save with no error). And
 * an exam with no building gets "Where is it?", which saves the building you pick.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, screen } from '@testing-library/react-native';

import { ExamWherePrompt } from '@/components/exam-where-prompt';
import { QuickAddCard } from '@/components/quick-add-card';
import { readNoteWithGemini } from '@/lib/gemini';
import { draftFromReading } from '@/lib/note-reading';
import { loadTodos, saveTodos, setSampleStorage } from '@/lib/storage';
import type { TodoItem } from '@/lib/todos';
import { renderWithStores } from '@/test-utils/render-with-stores';

// Tests never reach the internet, so Gemini is stood in for: on the phone it reads the + card
// first (when the app has a key), and the app's own reading is the fallback.
jest.mock('@/lib/gemini', () => ({
  ...jest.requireActual('@/lib/gemini'),
  readNoteWithGemini: jest.fn(),
}));
const mockGemini = readNoteWithGemini as jest.MockedFunction<typeof readNoteWithGemini>;

beforeEach(async () => {
  setSampleStorage(false);
  await AsyncStorage.clear();
});

async function typeFinalAndSave() {
  const onAddTodos = jest.fn(async () => undefined);
  const onSaved = jest.fn();
  await renderWithStores(
    <QuickAddCard onAddTodos={onAddTodos} onSaved={onSaved} onCancel={() => undefined} />,
  );
  await fireEvent.changeText(
    await screen.findByPlaceholderText(/MP3 due Friday/),
    'CS 124 final Dec 14 7 PM Foellinger',
  );
  await fireEvent.press(screen.getByText('Next'));
  // The summary line says what it understood, since the date pickers are blank on the web.
  expect(await screen.findByText(/^Exam · .* · Foellinger Auditorium$/)).toBeTruthy();
  await fireEvent.press(screen.getByText('Save exam'));
  return { onAddTodos, onSaved };
}

/** What Save exam handed to To-Do: one exam, 3 hours, at Foellinger, on Dec 14 at 7 PM. */
function expectFinalSaved(onAddTodos: jest.Mock, onSaved: jest.Mock, title: string) {
  expect(onAddTodos).toHaveBeenCalledTimes(1);
  const [[saved]] = onAddTodos.mock.calls as unknown as [[Record<string, unknown>[]]];
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({
    title,
    kind: 'exam',
    location: 'Foellinger Auditorium',
  });
  const start = saved[0].dueAt as Date;
  const end = saved[0].endsAt as Date;
  expect([start.getMonth(), start.getDate(), start.getHours()]).toEqual([11, 14, 19]);
  expect((end.getTime() - start.getTime()) / 3_600_000).toBe(3);
  expect(onSaved).toHaveBeenCalledWith(
    `Added "${title}" to To-Do. Day will plan the trip to Foellinger Auditorium.`,
  );
}

it("saves a final Gemini reads as an 'event' as a 3-hour exam (the phone's usual path)", async () => {
  mockGemini.mockResolvedValue([
    draftFromReading({
      kind: 'event',
      title: 'CS 124 Final',
      date: '2026-12-14',
      start_time: '19:00',
      end_time: null,
      location: 'Foellinger Auditorium',
    }),
  ]);
  const { onAddTodos, onSaved } = await typeFinalAndSave();
  expectFinalSaved(onAddTodos, onSaved, 'CS 124 Final');
});

it("saves a typed final as an exam with the app's own reading when Gemini fails", async () => {
  mockGemini.mockRejectedValue(new Error('offline'));
  const { onAddTodos, onSaved } = await typeFinalAndSave();
  expectFinalSaved(onAddTodos, onSaved, 'CS 124 final');
});

it('asks "Where is it?" for an exam with no building and saves the building picked', async () => {
  const exam: TodoItem = {
    id: 'final',
    title: 'MATH 241 Final',
    dueAt: new Date(2026, 11, 15, 8).toISOString(),
    done: false,
    createdAt: new Date(2026, 10, 25).toISOString(),
    kind: 'exam',
    location: '',
    endsAt: new Date(2026, 11, 15, 11).toISOString(),
  };
  await saveTodos([exam]);
  await renderWithStores(<ExamWherePrompt todo={exam} />);
  await fireEvent.press(await screen.findByText('Where is it? Add the building to get a trip.'));
  await fireEvent.press(await screen.findByText('Lincoln Hall'));
  const [stored] = await loadTodos();
  expect(stored.location).toBe('Lincoln Hall');
});
