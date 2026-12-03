/**
 * The To-Do tab shows what's due first: the assignment list comes before the weekly workload
 * and homework plan cards, with overdue work at the very top.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { screen } from '@testing-library/react-native';

import TodoScreen from '@/app/todo';
import { addDays, atMinutes, startOfDay } from '@/lib/schedule';
import { saveTodos } from '@/lib/storage';
import type { TodoItem } from '@/lib/todos';
import { renderWithStores } from '@/test-utils/render-with-stores';

const HOUR = 60 * 60 * 1000;
const NOON = 12 * 60;

function todo(id: string, title: string, dueAt: Date): TodoItem {
  return {
    id,
    title,
    dueAt: dueAt.toISOString(),
    done: false,
    createdAt: new Date(Date.now() - 24 * HOUR).toISOString(),
  };
}

beforeEach(async () => {
  await AsyncStorage.clear();
});

it('lists overdue and upcoming work above the planning cards', async () => {
  // Noon tomorrow is always under "Tomorrow", whatever time the test runs. (A fixed number of
  // hours from now is not: in the evening it lands under the list's own "This week".)
  const noonTomorrow = atMinutes(addDays(startOfDay(new Date()), 1), NOON);
  await saveTodos([
    todo('late', 'Quiz 4', new Date(Date.now() - 3 * HOUR)),
    todo('next', 'MP3', noonTomorrow),
  ]);
  await renderWithStores(<TodoScreen />);
  // MP3 shows in its row and again in the planning cards.
  await screen.findAllByText('MP3');

  const headers = screen
    .getAllByRole('header')
    .map((header) => [header.props.children].flat().join(''));

  const overdue = headers.findIndex((text) => text.startsWith('Overdue'));
  const upcoming = headers.findIndex((text) => text.startsWith('Tomorrow'));
  // The list can have a "This week" section too, so the workload card is the last one.
  const workload = headers.lastIndexOf('This week');
  const plan = headers.indexOf('Plan');

  expect(overdue).toBeGreaterThanOrEqual(0);
  expect(upcoming).toBeGreaterThan(overdue);
  expect(workload).toBeGreaterThan(upcoming);
  expect(plan).toBeGreaterThan(upcoming);
});
