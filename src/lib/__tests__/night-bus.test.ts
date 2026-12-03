/**
 * Bus-mode leave reminders on a day with almost no buses (Thanksgiving): when Google's only bus
 * is a 12:49 AM night bus for a 10 AM class, the reminders plan the walk instead of waking you
 * up at half past midnight. On a normal day they still use the bus. Nothing reaches Google.
 */
import type { CommuteRoute } from '@/lib/google-routes';
import { DEFAULT_SETTINGS, type ClassMeeting, type PlannerSettings } from '@/lib/schedule';

const at = (hours: number, minutes = 0) => new Date(2026, 10, 26, hours, minutes); // Thu Nov 26

function busRoute(departHour: number, departMinute: number): CommuteRoute {
  const departsAt = at(departHour, departMinute);
  const option: CommuteRoute = {
    minutes: 20,
    start: { latitude: 40.1, longitude: -88.22 },
    end: { latitude: 40.11, longitude: -88.23 },
    segments: [],
    rides: [
      {
        lineShortName: departHour < 5 ? '130' : '22',
        lineName: departHour < 5 ? 'Silver Limited' : 'Illini',
        color: '#5A1D5A',
        textColor: '#FFFFFF',
        headsign: 'Campus',
        departureStop: 'Gregory at Third',
        departureStopLocation: null,
        arrivalStop: 'Siebel Center',
        departsAt,
        arrivesAt: new Date(departsAt.getTime() + 15 * 60_000),
      },
    ],
    walkToFirstStopMinutes: 4,
    options: [],
  };
  return { ...option, options: [option] };
}
const mockWalk: CommuteRoute = {
  minutes: 12,
  start: { latitude: 40.1, longitude: -88.22 },
  end: { latitude: 40.11, longitude: -88.23 },
  segments: [],
  rides: [],
  walkToFirstStopMinutes: 0,
  options: [],
};

let mockBusForToday: CommuteRoute = busRoute(0, 49);
jest.mock('@/lib/google-routes', () => ({
  ...jest.requireActual('@/lib/google-routes'),
  fetchCommuteRoute: jest.fn(async (request: { mode: 'walk' | 'bus' }) =>
    request.mode === 'bus' ? mockBusForToday : mockWalk,
  ),
}));

// Without a Maps key the planner plans nothing at all, which would pass for the wrong reason.
process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY = 'test-key';
const { planLeaveReminders } = jest.requireActual<typeof import('@/hooks/use-leave-reminders')>(
  '@/hooks/use-leave-reminders',
);

const cs124: ClassMeeting = {
  id: 'cs',
  name: 'CS 124 Lecture',
  building: 'Siebel Center',
  days: [4],
  startMinutes: 10 * 60,
  endMinutes: 10 * 60 + 50,
};
const settings: PlannerSettings = {
  ...DEFAULT_SETTINGS,
  homeAddress: '1010 W Illinois St, Urbana',
  travelMode: 'bus',
};

it('walks instead when the only bus is a night bus hours early', async () => {
  mockBusForToday = busRoute(0, 49);
  const reminders = await planLeaveReminders([cs124], [], settings, at(0, 0), null);
  expect(reminders.length).toBeGreaterThan(0);
  // A 12-minute walk for 10:00 means leaving around 9:40, not at half past midnight.
  expect(reminders.every((reminder) => reminder.at >= at(9, 0))).toBe(true);
});

it('still takes the bus on a normal day', async () => {
  mockBusForToday = busRoute(9, 20);
  const reminders = await planLeaveReminders([cs124], [], settings, at(0, 0), null);
  expect(reminders.some((reminder) => /22 Illini/.test(`${reminder.title} ${reminder.body}`))).toBe(
    true,
  );
});
