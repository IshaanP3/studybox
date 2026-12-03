/**
 * Screen tests: every tab, the welcome cards, and the Insights page open without crashing, with
 * no data, with a typical student's data, and in sample mode. Native modules and the network
 * are stood in for in jest.setup.tsx, so nothing here reaches the internet.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import ClassesScreen from '@/app/classes';
import DayScreen from '@/app/(day)/index';
import DormScreen from '@/app/dorm';
import MapScreen from '@/app/map';
import SettingsScreen from '@/app/(day)/settings';
import TodoScreen from '@/app/todo';
import { InsightsSheet } from '@/components/insights-sheet';
import { Welcome } from '@/components/welcome';
import { sampleWeek } from '@/lib/sample-data';
import {
  SAMPLE_SEMESTER,
  saveClasses,
  savePlaces,
  saveSampleMode,
  saveSemester,
  saveSettings,
  saveTodos,
  setSampleStorage,
} from '@/lib/storage';
import { renderWithStores } from '@/test-utils/render-with-stores';

/**
 * Saves a week of classes, places, settings, and to-dos as this student's own data, with a
 * semester that's always in session, so the tests pass on break days and after finals too.
 */
async function saveWeek() {
  const week = sampleWeek(new Date());
  await Promise.all([
    saveClasses(week.classes),
    savePlaces(week.places),
    saveSettings(week.settings),
    saveTodos(week.todos),
    saveSemester(SAMPLE_SEMESTER),
  ]);
}

type DataState = 'empty' | 'typical' | 'sample';

const SETUP: Record<DataState, () => Promise<void>> = {
  empty: async () => undefined,
  typical: saveWeek,
  sample: async () => {
    setSampleStorage(true);
    await saveWeek();
    setSampleStorage(false);
    await saveSampleMode(true);
  },
};

/** For each screen, text that only appears once it has loaded, in each data state. */
const SCREENS: {
  name: string;
  ui: () => ReactElement;
  expected: Record<DataState, string | RegExp>;
}[] = [
  {
    name: 'Day tab',
    ui: () => <DayScreen />,
    expected: { empty: 'No classes yet', typical: 'Go somewhere', sample: 'Sample data' },
  },
  {
    name: 'To-Do tab',
    ui: () => <TodoScreen />,
    expected: { empty: 'Nothing to do', typical: 'This week', sample: 'Sample data' },
  },
  {
    name: 'Map tab',
    ui: () => <MapScreen />,
    expected: {
      empty: 'No trip to show yet',
      typical: /Planning your trip/,
      sample: /Planning your trip/,
    },
  },
  {
    name: 'Classes tab',
    ui: () => <ClassesScreen />,
    // The calendar only draws the days on screen, so this checks the classes loaded instead.
    expected: { empty: 'No classes yet', typical: 'Remove all classes', sample: 'Sample data' },
  },
  {
    name: 'Dorm tab',
    ui: () => <DormScreen />,
    // Dining hours come from the internet, which tests never reach, so it stays loading.
    expected: {
      empty: 'Loading dining halls…',
      typical: 'Loading dining halls…',
      sample: 'Loading dining halls…',
    },
  },
  {
    name: 'Settings',
    ui: () => <SettingsScreen />,
    expected: { empty: 'Saved places', typical: 'ARC', sample: 'Sample data' },
  },
  {
    name: 'Welcome cards',
    ui: () => <Welcome />,
    expected: {
      empty: 'Try with sample data',
      typical: 'Try with sample data',
      sample: 'Try with sample data',
    },
  },
  {
    name: 'Insights page',
    ui: () => <InsightsSheet visible onClose={() => undefined} />,
    expected: { empty: 'Time on homework', typical: 'CS 124', sample: 'CS 124' },
  },
];

beforeEach(async () => {
  setSampleStorage(false);
  await AsyncStorage.clear();
});

describe.each(['empty', 'typical', 'sample'] as const)('with %s data', (state) => {
  it.each(SCREENS)('$name opens', async ({ ui, expected }) => {
    await SETUP[state]();
    await renderWithStores(ui());
    expect((await screen.findAllByText(expected[state])).length).toBeGreaterThan(0);
  });
});
