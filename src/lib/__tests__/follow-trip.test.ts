import {
  advanceStage,
  boardingRide,
  busStatusFor,
  describeFollowStep,
  type FollowedTrip,
  stopsBetween,
} from '@/lib/follow-trip';
import type { BusRide, CommuteRoute } from '@/lib/google-routes';
import type { ShapePoint } from '@/lib/mtd';

const at = (hours: number, minutes = 0) => new Date(2026, 10, 4, hours, minutes);

// A trip heading north up one street: walk east to the stop, ride north, walk east to class.
const start = { latitude: 40.11, longitude: -88.23 };
const stop = { latitude: 40.11, longitude: -88.228 };
const middle = { latitude: 40.113, longitude: -88.228 };
const getOff = { latitude: 40.116, longitude: -88.228 };
const end = { latitude: 40.116, longitude: -88.2265 };

const ride: BusRide = {
  lineShortName: '22',
  lineName: 'Illini',
  color: '#5A1D5A',
  textColor: '#FFFFFF',
  headsign: 'Campus',
  departureStop: 'Green & Wright',
  departureStopLocation: stop,
  arrivalStop: 'Siebel Center',
  departsAt: at(9),
  arrivesAt: at(9, 6),
};

const route: CommuteRoute = {
  minutes: 12,
  start,
  end,
  segments: [
    { mode: 'walk', points: [start, stop] },
    { mode: 'bus', points: [stop, middle, getOff], ride },
    { mode: 'walk', points: [getOff, end] },
  ],
  rides: [ride],
  walkToFirstStopMinutes: 3,
  options: [],
};

const trip: FollowedTrip = {
  route,
  className: 'CS 124 Lecture',
  building: 'Siebel Center',
  classStartsAt: at(9, 30),
  startLabel: 'You',
};

// The bus's path, a point every 0.001° of latitude (about 110 m), with a stop at most of them.
const shape: ShapePoint[] = [0, 1, 2, 3, 4, 5, 6].map((index) => ({
  latitude: 40.11 + index * 0.001,
  longitude: -88.228,
  distance: index * 110.54,
  stopId: index % 2 === 0 ? `STOP${index}` : null,
}));

describe('boardingRide', () => {
  it('finds where you get on and off the bus', () => {
    expect(boardingRide(route)).toEqual({ ride, boardAt: stop, getOffAt: getOff });
  });

  it('is null for a walking trip', () => {
    expect(boardingRide({ ...route, rides: [], segments: [route.segments[0]] })).toBeNull();
  });
});

describe('advanceStage', () => {
  it('waits at the stop while the bus is still there', () => {
    expect(advanceStage('to-stop', { route, position: stop, busLocation: stop })).toBe('to-stop');
  });

  it('knows you got on once you move away from the stop with the bus', () => {
    expect(advanceStage('to-stop', { route, position: middle, busLocation: middle })).toBe(
      'on-bus',
    );
  });

  it("doesn't think you got on when the bus passes without you", () => {
    expect(advanceStage('to-stop', { route, position: stop, busLocation: middle })).toBe('to-stop');
  });

  it('knows you got off at your stop, and that you reached class', () => {
    expect(advanceStage('on-bus', { route, position: getOff, busLocation: null })).toBe('to-class');
    expect(advanceStage('to-class', { route, position: end, busLocation: null })).toBe('arrived');
  });

  it('stays put until the phone knows where you are', () => {
    expect(advanceStage('on-bus', { route, position: null, busLocation: middle })).toBe('on-bus');
  });
});

describe('stopsBetween', () => {
  it('counts the stops still ahead before you get off', () => {
    // From just past the 40.112 stop: the 40.114 and 40.116 stops are left.
    expect(stopsBetween(shape, { latitude: 40.1125, longitude: -88.228 }, getOff)).toBe(2);
  });

  it("is null when you're off the bus's path", () => {
    expect(stopsBetween(shape, { latitude: 40.12, longitude: -88.24 }, getOff)).toBeNull();
  });
});

describe('describeFollowStep', () => {
  const base = {
    trip,
    departsAt: at(9),
    busStatus: busStatusFor(null, null, null),
    stopsLeft: null,
    now: at(8, 55),
  };

  it('says where to walk and where the bus is', () => {
    expect(describeFollowStep({ ...base, stage: 'to-stop' })).toEqual({
      title: 'Walk to Green & Wright',
      detail: '22 Illini at 9:00 AM · not on the road yet',
    });
    expect(
      describeFollowStep({ ...base, stage: 'to-stop', busStatus: { kind: 'coming', stopsAway: 1 } })
        .detail,
    ).toBe('22 Illini at 9:00 AM · 1 stop away');
  });

  it('says where to get off, later when the bus is late', () => {
    expect(
      describeFollowStep({ ...base, stage: 'on-bus', departsAt: at(9, 4), stopsLeft: 3 }),
    ).toEqual({ title: 'Get off at Siebel Center', detail: '3 stops to go · about 9:10 AM' });
  });

  it('walks you to class, then says you made it', () => {
    expect(describeFollowStep({ ...base, stage: 'to-class' })).toEqual({
      title: 'Walk to Siebel Center',
      detail: 'Arrive about 9:09 AM',
    });
    expect(describeFollowStep({ ...base, stage: 'arrived' })).toEqual({
      title: "You're at Siebel Center",
      detail: 'CS 124 Lecture starts at 9:30 AM',
    });
  });

  it('ends a trip long past its arrival time', () => {
    expect(describeFollowStep({ ...base, stage: 'to-stop', now: at(10) }).title).toBe(
      "You're at Siebel Center",
    );
  });
});
