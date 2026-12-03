/**
 * The exam-day card on Day: with a final later today, Day leads with it (time, building, study
 * so far, and what to bring), and ticking an item is saved. Without an exam there's no card.
 * Dates are relative to now, so this passes on any day.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, screen } from '@testing-library/react-native';

import DayScreen from '@/app/(day)/index';
import { sampleWeek } from '@/lib/sample-data';
import {
  loadExamChecklists,
  SAMPLE_SEMESTER,
  saveClasses,
  savePlaces,
  saveSemester,
  saveSettings,
  saveTodos,
  setSampleStorage,
} from '@/lib/storage';
import type { TodoItem } from '@/lib/todos';
import { renderWithStores } from '@/test-utils/render-with-stores';

async function saveWeek(extraTodos: TodoItem[]) {
  const week = sampleWeek(new Date());
  await Promise.all([
    saveClasses(week.classes),
    savePlaces(week.places),
    saveSettings(week.settings),
    saveTodos([...week.todos, ...extraTodos]),
    saveSemester(SAMPLE_SEMESTER),
  ]);
}

beforeEach(async () => {
  setSampleStorage(false);
  await AsyncStorage.clear();
});

it('leads with a final later today, and remembers what you ticked', async () => {
  const start = new Date(Date.now() + 2 * 3_600_000);
  start.setSeconds(0, 0);
  const final: TodoItem = {
    id: 'final-math',
    title: 'MATH 241 Final',
    dueAt: start.toISOString(),
    endsAt: new Date(start.getTime() + 3 * 3_600_000).toISOString(),
    done: false,
    createdAt: new Date().toISOString(),
    kind: 'exam',
    location: 'Lincoln Hall',
    guessMinutes: 600,
    minutesWorked: 390,
  };
  await saveWeek([final]);
  await renderWithStores(<DayScreen />);

  expect(await screen.findByText(/’s final$/)).toBeTruthy();
  expect(screen.getAllByText('MATH 241 Final').length).toBeGreaterThan(0);
  // The card's line and the exam's row in the timeline below both end with the building.
  expect(screen.getAllByText(/ · Lincoln Hall$/).length).toBeGreaterThan(0);
  expect(screen.getByText('Studied 6 h 30 min of about 10 h')).toBeTruthy();

  await fireEvent.press(screen.getByLabelText('iCard for MATH 241 Final'));
  expect((await loadExamChecklists())['final-math']).toEqual(['iCard']);
});

it('shows no exam-day card on a day without an exam', async () => {
  await saveWeek([]);
  await renderWithStores(<DayScreen />);
  expect((await screen.findAllByText('Go somewhere')).length).toBeGreaterThan(0);
  expect(screen.queryByText(/’s final$/)).toBeNull();
  expect(screen.queryByText('What to bring')).toBeNull();
});
