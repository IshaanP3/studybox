/**
 * No leave reminders or morning plan on a day off: on Fall Break the reminders are for the
 * first class day after it (Mon Nov 30), and without semester dates everything is as before.
 * Routes are stood in for, so nothing reaches Google.
 */
import { DEFAULT_SETTINGS, type ClassMeeting, type PlannerSettings } from '@/lib/schedule';
import { FALL_2026 } from '@/lib/semester';

jest.mock('@/lib/google-routes', () => ({
  ...jest.requireActual('@/lib/google-routes'),
  fetchCommuteRoute: jest.fn(async () => ({
    minutes: 12,
    start: { latitude: 40.1, longitude: -88.22 },
    end: { latitude: 40.11, longitude: -88.23 },
    segments: [],
    rides: [],
    walkToFirstStopMinutes: 0,
    options: [],
  })),
}));

// The planner reads the Maps key when it loads; without one it plans nothing at all, which
// would make "nothing on a break day" pass for the wrong reason.
process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY = 'test-key';
const { planFirstTrip, planLeaveReminders } = jest.requireActual<
  typeof import('@/hooks/use-leave-reminders')
>('@/hooks/use-leave-reminders');

const cs124: ClassMeeting = {
  id: 'cs',
  name: 'CS 124 Lecture',
  building: 'Siebel Center',
  days: [1, 3, 5],
  startMinutes: 10 * 60,
  endMinutes: 10 * 60 + 50,
};
const settings: PlannerSettings = {
  ...DEFAULT_SETTINGS,
  homeAddress: '1010 W Illinois St, Urbana',
  travelMode: 'walk',
};
const wednesdayOfBreak = new Date(2026, 10, 25, 7, 0);
const mondayAfterBreak = new Date(2026, 10, 30);

it('plans leave reminders for the day itself without semester dates, as before', async () => {
  const reminders = await planLeaveReminders([cs124], [], settings, wednesdayOfBreak, null);
  expect(reminders.length).toBeGreaterThan(0);
  expect(reminders.every((r) => r.at.getDate() === 25)).toBe(true);
});

it('plans no leave reminders during Fall Break, only for the Monday after', async () => {
  const reminders = await planLeaveReminders(
    [cs124],
    [],
    settings,
    wednesdayOfBreak,
    null,
    FALL_2026,
  );
  expect(reminders.length).toBeGreaterThan(0);
  expect(reminders.every((r) => r.at >= mondayAfterBreak)).toBe(true);
});

it('has no first trip (so no morning briefing or heads-up) on a day off', async () => {
  const plan = (semester?: typeof FALL_2026) =>
    planFirstTrip({
      classes: [cs124],
      exams: [],
      settings,
      prepMinutes: 40,
      day: wednesdayOfBreak,
      now: wednesdayOfBreak,
      forecast: null,
      semester,
    });
  expect(await plan()).not.toBeNull();
  expect(await plan(FALL_2026)).toBeNull();
});
