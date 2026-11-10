import { busLineLabel, leaveTimeForRoute } from '@/lib/commute';
import { formatClockTime } from '@/lib/format';
import { campusAddress, type ComputeRoutesResponse, parseCommuteRoute } from '@/lib/google-routes';
import { decodePolyline } from '@/lib/polyline';

// Two points: (38.5, -120.2) then (40.7, -120.95). From Google's polyline documentation.
const TWO_POINT_LINE = '_p~iF~ps|U_ulLnnqC';

const location = (latitude: number, longitude: number) => ({ latLng: { latitude, longitude } });

/** A trip shaped like the real Routes API answer: walk, walk, ride the 13 Silver, walk. */
const busTripResponse: ComputeRoutesResponse = {
  routes: [
    {
      duration: '911s',
      legs: [
        {
          startLocation: location(40.1, -88.22),
          endLocation: location(40.11, -88.23),
          steps: [
            {
              travelMode: 'WALK',
              staticDuration: '120s',
              polyline: { encodedPolyline: TWO_POINT_LINE },
            },
            {
              travelMode: 'WALK',
              staticDuration: '100s',
              polyline: { encodedPolyline: TWO_POINT_LINE },
            },
            {
              travelMode: 'TRANSIT',
              staticDuration: '370s',
              polyline: { encodedPolyline: TWO_POINT_LINE },
              transitDetails: {
                headsign: 'Orchard Downs',
                transitLine: { name: 'Silver', nameShort: '13', color: '#cccccc' },
                stopDetails: {
                  departureStop: { name: 'Gregory & Dorner' },
                  arrivalStop: { name: 'Goodwin at Materials Research' },
                  departureTime: '2026-10-12T13:48:20Z',
                  arrivalTime: '2026-10-12T13:54:30Z',
                },
              },
            },
            {
              travelMode: 'WALK',
              staticDuration: '200s',
              polyline: { encodedPolyline: TWO_POINT_LINE },
            },
          ],
        },
      ],
    },
  ],
};

describe('decodePolyline', () => {
  it("decodes Google's documented example", () => {
    expect(decodePolyline(TWO_POINT_LINE)).toEqual([
      { latitude: 38.5, longitude: -120.2 },
      { latitude: 40.7, longitude: -120.95 },
    ]);
  });

  it('returns no points for an empty line', () => {
    expect(decodePolyline('')).toEqual([]);
  });
});

describe('parseCommuteRoute', () => {
  it('finds the bus ride and the walk to the stop', () => {
    const route = parseCommuteRoute(busTripResponse, 'Siebel Center');
    expect(route.minutes).toBe(16);
    expect(route.walkToFirstStopMinutes).toBe(4);
    expect(route.rides).toHaveLength(1);
    expect(busLineLabel(route.rides[0])).toBe('13 Silver');
    expect(route.rides[0].departureStop).toBe('Gregory & Dorner');
  });

  it('joins walking steps into one line on the map, separate from the bus', () => {
    const route = parseCommuteRoute(busTripResponse, 'Siebel Center');
    expect(route.segments.map((segment) => segment.mode)).toEqual(['walk', 'bus', 'walk']);
    expect(route.segments[0].points).toHaveLength(4);
  });

  it('explains when Google finds no route', () => {
    expect(() => parseCommuteRoute({}, 'Nowhere')).toThrow("couldn't find a route to Nowhere");
  });
});

describe('bus options', () => {
  it('keeps every route that uses a bus, earliest departure first', () => {
    const [busRoute] = busTripResponse.routes ?? [];
    const laterBus = JSON.parse(JSON.stringify(busRoute));
    laterBus.legs[0].steps[2].transitDetails.stopDetails.departureTime = '2026-10-12T13:58:20Z';
    const walkOnly = { ...busRoute, legs: [{ ...busRoute.legs?.[0], steps: [] }] };
    const route = parseCommuteRoute({ routes: [laterBus, busRoute, walkOnly] }, 'Siebel Center');
    expect(route.options.map((option) => option.rides[0].departsAt.toISOString())).toEqual([
      '2026-10-12T13:48:20.000Z',
      '2026-10-12T13:58:20.000Z',
    ]);
  });
});

describe('leaveTimeForRoute', () => {
  const classStartsAt = new Date('2026-10-12T14:00:00Z');

  it('leaves for the bus early enough to walk to the stop', () => {
    const route = parseCommuteRoute(busTripResponse, 'Siebel Center');
    const leaveAt = leaveTimeForRoute('bus', route, classStartsAt, 5);
    expect(leaveAt?.toISOString()).toBe('2026-10-12T13:44:20.000Z');
  });

  it('has no bus leave time when Google says to walk the whole way', () => {
    const walkOnlyResponse: ComputeRoutesResponse = {
      routes: [
        {
          duration: '600s',
          legs: [
            {
              startLocation: location(40.1, -88.22),
              endLocation: location(40.11, -88.23),
              steps: [{ travelMode: 'WALK', staticDuration: '600s' }],
            },
          ],
        },
      ],
    };
    const walkOnly = parseCommuteRoute(walkOnlyResponse, 'Siebel Center');
    expect(leaveTimeForRoute('bus', walkOnly, classStartsAt, 5)).toBeNull();
    expect(
      formatClockTime(leaveTimeForRoute('walk', walkOnly, classStartsAt, 5) ?? new Date(0)),
    ).toBe(formatClockTime(new Date('2026-10-12T13:45:00Z')));
  });
});

describe('campusAddress', () => {
  it('adds the university to a bare building name', () => {
    expect(campusAddress('Siebel Center')).toBe(
      'Siebel Center, University of Illinois Urbana-Champaign',
    );
  });

  it('refuses an empty building instead of guessing the middle of campus', () => {
    expect(() => campusAddress('  ')).toThrow('needs a building');
  });

  it('leaves a full address alone', () => {
    expect(campusAddress('201 N Goodwin Ave, Urbana, IL')).toBe('201 N Goodwin Ave, Urbana, IL');
  });
});
