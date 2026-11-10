import {
  distanceMeters,
  fetchBusLocations,
  hexColor,
  matchDeparture,
  nearestStops,
} from '@/lib/mtd';

function mockFetchResponse(status: number, body: unknown) {
  globalThis.fetch = jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  });
}

const illiniUnion = { latitude: 40.1092, longitude: -88.2272 };
const siebel = { latitude: 40.1138, longitude: -88.2249 };

describe('fetchBusLocations', () => {
  it('keeps buses on a route, with colors ready for the map, and skips parked buses', async () => {
    mockFetchResponse(200, {
      result: [
        {
          vehicleId: '1350',
          location: { latitude: 40.11, longitude: -88.2 },
          trip: { headsign: 'South to Vet-Med' },
          route: { shortName: '130', longName: 'Silver', color: 'cccccc', textColor: '000000' },
        },
        {
          vehicleId: '1346',
          location: { latitude: 40.1, longitude: -88.1 },
          trip: null,
          route: null,
        },
      ],
    });
    const buses = await fetchBusLocations('key');
    expect(buses).toEqual([
      {
        vehicleId: '1350',
        coordinate: { latitude: 40.11, longitude: -88.2 },
        headsign: 'South to Vet-Med',
        shortName: '130',
        name: 'Silver',
        color: '#cccccc',
        textColor: '#000000',
      },
    ]);
  });

  it("passes along MTD's error message", async () => {
    mockFetchResponse(401, { result: null, error: { message: 'Invalid API key.' } });
    await expect(fetchBusLocations('bad-key')).rejects.toThrow('Invalid API key.');
  });
});

describe('hexColor', () => {
  it('adds a # to bare hex and falls back on anything else', () => {
    expect(hexColor('008063', '#000000')).toBe('#008063');
    expect(hexColor(null, '#000000')).toBe('#000000');
    expect(hexColor('green', '#000000')).toBe('#000000');
  });
});

describe('nearestStops', () => {
  it('measures campus distances in meters', () => {
    expect(distanceMeters(illiniUnion, siebel)).toBeGreaterThan(500);
    expect(distanceMeters(illiniUnion, siebel)).toBeLessThan(600);
  });

  it('returns stops within the radius, nearest first', () => {
    const stops = [
      { id: 'far', name: 'Far', coordinate: { latitude: 40.2, longitude: -88.3 } },
      { id: 'siebel', name: 'Siebel', coordinate: siebel },
      { id: 'union', name: 'Union', coordinate: illiniUnion },
    ];
    expect(nearestStops(stops, illiniUnion, 1000, 5).map((stop) => stop.id)).toEqual([
      'union',
      'siebel',
    ]);
  });
});

describe('matchDeparture', () => {
  const at = (hours: number, minutes: number) => new Date(2026, 9, 14, hours, minutes);
  const departure = (shortName: string, name: string, scheduled: Date, expected: Date) => ({
    id: `${shortName}-${scheduled.getTime()}`,
    shortName,
    name,
    color: '#000000',
    textColor: '#FFFFFF',
    headsign: '',
    minutes: 0,
    isRealTime: true,
    scheduledAt: scheduled,
    expectedAt: expected,
    stopId: null,
    vehicleId: null,
    vehicleLocation: null,
    shapeId: null,
  });

  it("finds the planned bus's live departure: same route, nearest scheduled time", () => {
    const ride = { lineShortName: '22', lineName: 'Illini', departsAt: at(8, 32) };
    const live = matchDeparture(ride, [
      departure('22', 'Illini', at(8, 22), at(8, 23)),
      departure('22', 'Illini', at(8, 32), at(8, 35)),
      departure('1', 'Yellow', at(8, 32), at(8, 32)),
    ]);
    expect(live?.expectedAt).toEqual(at(8, 35));
  });

  it('matches by route name when the numbers differ, and ignores far-off times', () => {
    const ride = { lineShortName: '13', lineName: 'Silver', departsAt: at(20, 0) };
    expect(
      matchDeparture(ride, [departure('130', 'Silver', at(20, 1), at(20, 2))])?.shortName,
    ).toBe('130');
    expect(matchDeparture(ride, [departure('13', 'Silver', at(21, 0), at(21, 0))])).toBeNull();
  });
});
