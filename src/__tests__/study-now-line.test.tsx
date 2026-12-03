/**
 * The "Study now" line: it names the work and when the session ends, and its Start button starts
 * the study timer for that work.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, screen } from '@testing-library/react-native';

import { StudyNowLine } from '@/components/study-now-line';
import { loadTimer, saveTodos, setSampleStorage } from '@/lib/storage';
import type { TimelineItem } from '@/lib/timeline';
import type { TodoItem } from '@/lib/todos';
import { renderWithStores } from '@/test-utils/render-with-stores';

beforeEach(async () => {
  setSampleStorage(false);
  await AsyncStorage.clear();
});

it('says what to study until when, and Start starts the timer', async () => {
  const start = new Date(2026, 11, 8, 13, 30);
  const end = new Date(2026, 11, 8, 14, 0);
  const final: TodoItem = {
    id: 'final',
    title: 'MATH 241 Final',
    dueAt: new Date(2026, 11, 11, 8).toISOString(),
    done: false,
    createdAt: start.toISOString(),
    kind: 'exam',
    location: 'Lincoln Hall',
  };
  await saveTodos([final]);
  const item: TimelineItem = {
    id: 'session',
    kind: 'suggested',
    start,
    end,
    title: 'Study for MATH 241 Final',
    detail: '',
    todo: final,
  };
  await renderWithStores(<StudyNowLine item={item} />);
  expect(await screen.findByText('Study now · MATH 241 Final · until 2:00 PM')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button'));
  expect((await loadTimer())?.todoId).toBe('final');
});
