/**
 * The Day screen's trip sentences: weather advice, lateness, the Walk/Bus summaries, "in 1 hr 5
 * min", where a trip starts, and the route in words. Real campus cases, so a changed word shows.
 */
import {
  describeLateness,
  describeOption,
  describeStart,
  describeTrip,
  describeWeatherAdvice,
  minutesUntil,
  timeUntil,
} from '@/lib/describe-trip';
import type { BusRide, CommuteRoute } from '@/lib/google-routes';
import { type ClassMeeting, DEFAULT_SETTINGS } from '@/lib/schedule';
import type { TripWeather } from '@/lib/weather';

const at = (hours: number, minutes: number) => new Date(2026, 10, 30, hours, minutes);
const HOME = { latitude: 40.1015, longitude: -88.2363 };
const SIEBEL = { latitude: 40.1138, longitude: -88.2249 };

function ride(overrides: Partial<BusRide> = {}): BusRide {
  return {
    lineShortName: '22',
    lineName: 'Illini',
    color: '#5A1D5A',
    textColor: '#FFFFFF',
    headsign: 'Orchard Downs',
    departureStop: 'Gregory at Fourth',
    departureStopLocation: null,
    arrivalStop: 'Illini Union',
    departsAt: at(9, 4),
    arrivesAt: at(9, 13),
    ...overrides,
  };
}

function busRoute(rides: BusRide[], options: CommuteRoute[] = []): CommuteRoute {
  return {
    minutes: 17,
    start: HOME,
    end: SIEBEL,
    segments: [],
    rides,
    walkToFirstStopMinutes: 4,
    options,
  };
}

const walkRoute: CommuteRoute = {
  minutes: 26,
  start: HOME,
  end: SIEBEL,
  segments: [],
  rides: [],
  walkToFirstStopMinutes: 0,
  options: [],
};
const cs124: ClassMeeting = {
  id: 'cs',
  name: 'CS 124 Lecture',
  building: 'Siebel Center',
  days: [1, 3, 5],
  startMinutes: 600,
  endMinutes: 650,
};
const rain: TripWeather = {
  kind: 'rain',
  label: 'Rain (70%) at 9 AM',
  extraWalkMinutes: 3,
  inWords: 'in the rain',
};
const snow: TripWeather = {
  kind: 'snow',
  label: 'Snow (80%) at 9 AM',
  extraWalkMinutes: 8,
  inWords: 'in snow',
};

describe('weather advice', () => {
  it('says to leave earlier or take the bus, on a rainy morning', () => {
    expect(describeWeatherAdvice(rain, busRoute([ride()]), 'morning')).toEqual({
      line: 'Leave 3 min earlier, or take the 22 Illini at 9:04 AM.',
      details:
        "Walking takes about 3 min longer in the rain, so you'll leave 3 min earlier and wake up earlier too. The bus leaves from Gregory at Fourth and gets you there by 9:17 AM.",
    });
  });

  it('says to bundle up when no bus helps, between classes in snow', () => {
    expect(describeWeatherAdvice(snow, null, 'next-class')).toEqual({
      line: 'Leave 8 min earlier and bundle up.',
      details:
        "Walking takes about 8 min longer in snow, so you'll leave 8 min earlier. No bus helps on this trip.",
    });
  });
});

describe('lateness', () => {
  it('counts minutes late, on time, and early against the class start', () => {
    expect(describeLateness(at(10, 6), at(10, 0))).toBe('6 min late');
    expect(describeLateness(at(10, 0), at(10, 0))).toBe('just in time');
    expect(describeLateness(at(9, 58), at(10, 0))).toBe('2 min early');
  });
});

describe('Walk and Bus summaries', () => {
  it('shows the walk time, the bus options, or why there are none', () => {
    expect(describeOption('walk', { status: 'ready', route: walkRoute })).toBe('26 min');
    const three = busRoute([ride()], [busRoute([ride()]), busRoute([ride()]), busRoute([ride()])]);
    expect(describeOption('bus', { status: 'ready', route: three })).toBe('3 options');
    expect(
      describeOption('bus', { status: 'ready', route: busRoute([ride()], [busRoute([ride()])]) }),
    ).toBe('1 option');
    expect(describeOption('bus', { status: 'ready', route: busRoute([]) })).toBe('No bus helps');
    expect(describeOption('walk', { status: 'loading' })).toBe('Checking…');
    expect(describeOption('bus', { status: 'error', message: 'offline' })).toBe('Unavailable');
  });
});

describe('time until', () => {
  it('reads minutes, hours and minutes, or now', () => {
    expect(timeUntil(at(10, 5), at(9, 0))).toBe('in 1 hr 5 min');
    expect(timeUntil(at(9, 12), at(9, 0))).toBe('in 12 min');
    expect(timeUntil(at(8, 59), at(9, 0))).toBe('now');
    expect(minutesUntil(new Date(at(9, 0).getTime() + 90_000), at(9, 0))).toBe(2);
  });
});

describe('where a trip starts', () => {
  it('explains planning from here, or from home and why', () => {
    expect(describeStart(true, 'ready')).toBe('Planned from where you are now.');
    expect(describeStart(false, 'denied')).toBe(
      'Planned from home, since location is off. Turn it on for Expo Go in iPhone Settings to plan from where you are.',
    );
    expect(describeStart(false, 'loading')).toBe('Planned from home until your location is found.');
  });
});

describe('the route in words', () => {
  it('describes a walk with the early arrival', () => {
    expect(describeTrip('walk', walkRoute, cs124, DEFAULT_SETTINGS)).toBe(
      '26 min walk to Siebel Center, arriving 5 min early.',
    );
  });

  it('describes a bus with a transfer', () => {
    const transfer = busRoute([
      ride(),
      ride({ lineShortName: '5', lineName: 'Green', departsAt: at(9, 15) }),
    ]);
    expect(describeTrip('bus', transfer, cs124, DEFAULT_SETTINGS)).toBe(
      'Walk 4 min to Gregory at Fourth and take the 22 Illini at 9:04 AM. Get off at Illini Union, then 1 more bus.',
    );
  });
});
