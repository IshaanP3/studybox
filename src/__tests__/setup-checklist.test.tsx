import AsyncStorage from '@react-native-async-storage/async-storage';
import { screen } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';

import DayScreen from '@/app/(day)/index';
import { DEFAULT_SETTINGS, type PlannerSettings } from '@/lib/schedule';
import { setupProgress, setupSteps } from '@/lib/setup';
import { saveClasses, saveSampleMode, saveSettings, setSampleStorage } from '@/lib/storage';
import { renderWithStores } from '@/test-utils/render-with-stores';

const home = {
  formattedAddress: '1010 W Illinois St, Urbana, IL 61801',
  latitude: 40.1108,
  longitude: -88.2219,
};
const lecture = {
  id: 'cs124',
  name: 'CS 124 Lecture',
  building: 'Foellinger Auditorium',
  days: [1, 3, 5],
  startMinutes: 600,
  endMinutes: 650,
};
const withHome: PlannerSettings = { ...DEFAULT_SETTINGS, homeAddress: 'ISR', homePlace: home };

describe('setupSteps', () => {
  it('ticks off each step by what is really there', () => {
    const steps = setupSteps({
      settings: { ...withHome, canvasSkipped: true },
      classCount: 2,
      notificationsAllowed: false,
    });
    expect(steps.map((step) => [step.key, step.done, step.skipped])).toEqual([
      ['home', true, false],
      ['classes', true, false],
      ['canvas', false, true],
      ['reminders', false, false],
    ]);
    expect(setupProgress(steps)).toEqual({ finished: 3, total: 4, complete: false });
  });

  it('is complete with everything done or skipped', () => {
    const steps = setupSteps({
      settings: { ...withHome, canvasFeedUrl: 'https://canvas.illinois.edu/feeds/calendars/x.ics' },
      classCount: 1,
      notificationsAllowed: true,
    });
    expect(setupProgress(steps).complete).toBe(true);
  });
});

describe('the setup checklist on the Day tab', () => {
  beforeEach(async () => {
    setSampleStorage(false);
    await AsyncStorage.clear();
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({
      status: 'denied',
    } as Awaited<ReturnType<typeof Notifications.getPermissionsAsync>>);
  });

  it('starts at 0 of 4 on a fresh install', async () => {
    await renderWithStores(<DayScreen />);
    expect(await screen.findByText('Set up your planner · 0 of 4')).toBeTruthy();
  });

  it('counts a confirmed home and a class', async () => {
    await saveSettings(withHome);
    await saveClasses([lecture]);
    await renderWithStores(<DayScreen />);
    expect(await screen.findByText('Set up your planner · 2 of 4')).toBeTruthy();
  });

  it('goes away at 4 of 4, and never shows with sample data', async () => {
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({
      status: 'granted',
    } as Awaited<ReturnType<typeof Notifications.getPermissionsAsync>>);
    await saveSettings({ ...withHome, canvasSkipped: true });
    await saveClasses([lecture]);
    await renderWithStores(<DayScreen />);
    expect(await screen.findByText('Timeline')).toBeTruthy();
    expect(screen.queryByText(/Set up your planner/)).toBeNull();

    screen.unmount();
    await AsyncStorage.clear();
    await saveSampleMode(true);
    await renderWithStores(<DayScreen />);
    expect(await screen.findByText('Sample data')).toBeTruthy();
    expect(screen.queryByText(/Set up your planner/)).toBeNull();
  });
});
