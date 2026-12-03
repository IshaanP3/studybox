/**
 * Settings → Reminders shows the bedtime switch (on by default) with the sleep goal (8 hours by
 * default), and picking 7 hours saves it.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, screen } from '@testing-library/react-native';

import SettingsScreen from '@/app/(day)/settings';
import { loadPlannerData, saveSettings, setSampleStorage } from '@/lib/storage';
import { DEFAULT_SETTINGS } from '@/lib/schedule';
import { renderWithStores } from '@/test-utils/render-with-stores';

beforeEach(async () => {
  setSampleStorage(false);
  await AsyncStorage.clear();
  await saveSettings({ ...DEFAULT_SETTINGS, homeAddress: '1010 W Illinois St, Urbana' });
});

it('shows the bedtime reminder on, with an 8-hour sleep goal, and saves a new goal', async () => {
  await renderWithStores(<SettingsScreen />);
  expect(await screen.findByText('Bedtime')).toBeTruthy();
  expect(screen.getByLabelText('Bedtime reminder').props.value).toBe(true);
  expect(screen.getByText('8 h')).toBeTruthy();

  await fireEvent.press(screen.getByLabelText('7 hours of sleep'));
  expect((await loadPlannerData()).settings.sleepMinutes).toBe(7 * 60);
});
