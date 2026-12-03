/**
 * The Day tab on a day off: a break card saying until when, then the next class day's plan, and
 * no "Done for today". On a normal day there's no break card. Dates are relative to today, so
 * this passes on any date.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { screen } from '@testing-library/react-native';

import DayScreen from '@/app/(day)/index';
import { formatShortDate } from '@/lib/format';
import { sampleWeek } from '@/lib/sample-data';
import { addDays, startOfDay } from '@/lib/schedule';
import { dayKey } from '@/lib/semester';
import {
  SAMPLE_SEMESTER,
  saveClasses,
  savePlaces,
  saveSemester,
  saveSettings,
  saveTodos,
  setSampleStorage,
} from '@/lib/storage';
import { renderWithStores } from '@/test-utils/render-with-stores';

async function saveWeekWithDaysOff(daysOff: typeof SAMPLE_SEMESTER.daysOff) {
  const week = sampleWeek(new Date());
  await Promise.all([
    saveClasses(week.classes),
    savePlaces(week.places),
    saveSettings(week.settings),
    saveTodos(week.todos),
    saveSemester({ ...SAMPLE_SEMESTER, daysOff }),
  ]);
}

beforeEach(async () => {
  setSampleStorage(false);
  await AsyncStorage.clear();
});

it('shows the break card, until when, and no "Done for today" on a day off', async () => {
  const lastDayOff = addDays(startOfDay(new Date()), 2);
  await saveWeekWithDaysOff([
    { name: 'Pretend Break', start: dayKey(new Date()), end: dayKey(lastDayOff) },
  ]);
  await renderWithStores(<DayScreen />);
  expect(await screen.findByText('No classes · Pretend Break')).toBeTruthy();
  expect(
    screen.getByText(
      `Until ${formatShortDate(lastDayOff)}. Here's your plan for the next class day.`,
    ),
  ).toBeTruthy();
  expect(screen.queryByText('Done for today')).toBeNull();
});

it('shows no break card on a normal class day', async () => {
  await saveWeekWithDaysOff([]);
  await renderWithStores(<DayScreen />);
  expect((await screen.findAllByText('Go somewhere')).length).toBeGreaterThan(0);
  expect(screen.queryByText(/^No classes · /)).toBeNull();
});
