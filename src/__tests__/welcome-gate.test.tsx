/**
 * Settings → Show intro again opens the welcome cards a new user sees, and closing them brings
 * the app back with the student's own data untouched.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, screen } from '@testing-library/react-native';

import SettingsScreen from '@/app/(day)/settings';
import { WelcomeGate } from '@/components/welcome-gate';
import { sampleWeek } from '@/lib/sample-data';
import {
  loadPlannerData,
  loadSampleMode,
  saveClasses,
  saveSettings,
  saveWelcomeSeen,
  setSampleStorage,
} from '@/lib/storage';
import { renderWithStores } from '@/test-utils/render-with-stores';

beforeEach(async () => {
  setSampleStorage(false);
  await AsyncStorage.clear();
});

/** A student who already set up the app: classes, a home, and the welcome cards seen. */
async function saveSetUpStudent() {
  const week = sampleWeek(new Date());
  await Promise.all([saveClasses(week.classes), saveSettings(week.settings), saveWelcomeSeen()]);
  return week;
}

it('opens the welcome cards from Settings and closes them with your data unchanged', async () => {
  const week = await saveSetUpStudent();
  await renderWithStores(
    <WelcomeGate>
      <SettingsScreen />
    </WelcomeGate>,
  );

  await fireEvent.press(await screen.findByText('Show intro again'));
  expect(await screen.findByText('Try with sample data')).toBeOnTheScreen();
  expect(screen.queryByText('Show intro again')).not.toBeOnTheScreen();

  await fireEvent.press(screen.getByText('Set up my own'));
  expect(await screen.findByText('Show intro again')).toBeOnTheScreen();
  const saved = await loadPlannerData();
  expect(saved.classes).toHaveLength(week.classes.length);
  expect(saved.settings.homeAddress).toBe(week.settings.homeAddress);
  expect(await loadSampleMode()).toBe(false);
});

it('stays on the app for a set-up student until the intro is asked for', async () => {
  await saveSetUpStudent();
  await renderWithStores(
    <WelcomeGate>
      <SettingsScreen />
    </WelcomeGate>,
  );
  expect(await screen.findByText('Show intro again')).toBeOnTheScreen();
  expect(screen.queryByText('Try with sample data')).not.toBeOnTheScreen();
});
