/**
 * Live service check: asks each real service StudyBox depends on one question and runs the answer
 * through the app's own code. `npm test` never reaches the internet (jest.setup.tsx holds every
 * request), so this is the only check that notices when a service changes its answer, retires a
 * model, or rejects a key. Run it with `npm run test:live`; tests whose key is missing from .env
 * are skipped.
 *
 * The questions are fixed campus places, never Ishaan's own addresses or data.
 */
import { DINING_HALLS, fetchHours, fetchMenu, mealsOn, menuForMeal } from '@/lib/dining';
import { guessWorkloadWithGemini } from '@/lib/gemini';
import { findPlace } from '@/lib/google-places';
import { campusAddress, fetchCommuteRoute } from '@/lib/google-routes';
import {
  distanceMeters,
  fetchBusLocations,
  fetchBusStops,
  fetchDepartures,
  fetchShape,
  nearestStops,
} from '@/lib/mtd';
import type { LatLng } from '@/lib/polyline';
import { CAMPUS_CENTER, fetchForecast } from '@/lib/weather';

const GOOGLE_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ?? '';
const MTD_KEY = process.env.EXPO_PUBLIC_MTD_API_KEY ?? '';
const GEMINI_KEY = process.env.EXPO_PUBLIC_GEMINI_API_KEY ?? '';

/** Runs the test only when its key is in .env. */
function withKey(key: string): jest.It {
  return key === '' ? it.skip : it;
}

const SIEBEL: LatLng = { latitude: 40.1138, longitude: -88.2249 };
const GRAINGER_LIBRARY: LatLng = { latitude: 40.1125, longitude: -88.2269 };
const ARC: LatLng = { latitude: 40.1015, longitude: -88.2363 };
const MS_PER_HOUR = 60 * 60_000;

/** The next weekday (not today) at 10:00 AM, when buses run on their school-day schedule. */
function nextWeekdayAt10(): Date {
  const day = new Date();
  day.setHours(10, 0, 0, 0);
  do {
    day.setDate(day.getDate() + 1);
  } while (day.getDay() === 0 || day.getDay() === 6);
  return day;
}

jest.setTimeout(30_000);

describe('Open-Meteo weather', () => {
  it('gives about three days of hourly forecasts with believable temperatures', async () => {
    const hours = await fetchForecast(CAMPUS_CENTER);

    expect(hours.length).toBeGreaterThanOrEqual(48);
    for (const hour of hours) {
      expect(hour.temperatureF).toBeGreaterThan(-40);
      expect(hour.temperatureF).toBeLessThan(115);
      expect(hour.precipitationChance).toBeGreaterThanOrEqual(0);
      expect(hour.precipitationChance).toBeLessThanOrEqual(100);
    }
    // timeformat=unixtime: the hours must be real times around now, not 1970.
    expect(Math.abs(hours[0].start.getTime() - Date.now())).toBeLessThan(36 * MS_PER_HOUR);
  });
});

describe('University Housing dining', () => {
  it('lists this week’s meal times for all four residence halls', async () => {
    const periods = await fetchHours();
    // The page also lists cafés and markets (other IDs, "Daily Menu" rows); the app leaves
    // those out on purpose. A renumbered residence hall would silently vanish from the Dorm
    // tab, so each of the four must still appear. (Over a break, a closed hall fails this.)
    const listedIds = new Set(periods.map((period) => period.hallId));
    for (const hall of DINING_HALLS) {
      expect({ hall: hall.name, listed: listedIds.has(hall.id) }).toEqual({
        hall: hall.name,
        listed: true,
      });
    }
    const hallPeriods = periods.filter((period) =>
      DINING_HALLS.some((hall) => hall.id === period.hallId),
    );
    // A meal must end after it starts: a close at "0:00" would be read as that morning.
    for (const period of hallPeriods) {
      const hours = (period.endsAt.getTime() - period.startsAt.getTime()) / MS_PER_HOUR;
      expect(hours).toBeGreaterThan(0);
      expect(hours).toBeLessThan(14);
    }
  });

  it('posts a menu, split into stations, for a hall serving in the next few days', async () => {
    const periods = await fetchHours();
    // fetchMenu turns anything unexpected into an empty list, which the app shows as
    // "No menu posted yet". A hall with listed meal times should have a posted menu.
    for (let offset = 0; offset < 3; offset += 1) {
      const day = new Date();
      day.setDate(day.getDate() + offset);
      for (const hall of DINING_HALLS) {
        const meals = mealsOn(periods, hall.id, day);
        if (meals.length === 0) {
          continue;
        }
        const rows = await fetchMenu(hall.id, day);
        expect(rows.length).toBeGreaterThan(0);
        const servedMeal = meals.find((meal) => rows.some((row) => row.Meal === meal.name));
        // The hours page and the menu must name meals the same way ("Lunch" and "Lunch").
        expect(servedMeal).toBeDefined();
        const stations = menuForMeal(rows, servedMeal?.name ?? '', hall.name);
        expect(stations.length).toBeGreaterThan(0);
        expect(stations[0].courses[0].items.length).toBeGreaterThan(0);
        return;
      }
    }
    throw new Error('No hall lists any meals in the next three days.');
  });
});

describe('MTD buses', () => {
  withKey(MTD_KEY)('lists campus stops, with some near Siebel Center', async () => {
    const stops = await fetchBusStops(MTD_KEY);

    expect(stops.length).toBeGreaterThan(300);
    expect(nearestStops(stops, SIEBEL, 400, 5).length).toBeGreaterThan(0);
  });

  withKey(MTD_KEY)(
    'gives departures at the stop nearest Siebel, with their route paths',
    async () => {
      const stops = await fetchBusStops(MTD_KEY);
      const [stop] = nearestStops(stops, SIEBEL, 400, 1);
      const departures = await fetchDepartures(stop.id, MTD_KEY);

      // Late at night there may be none; the call still has to succeed.
      for (const departure of departures) {
        expect(departure.shortName).not.toBe('');
        expect(Number.isFinite(departure.minutes)).toBe(true);
        expect(departure.expectedAt).not.toBeNull();
      }
      const withShape = departures.find((departure) => departure.shapeId !== null);
      if (withShape?.shapeId) {
        // Following a bus counts "stops away" along this path.
        const shape = await fetchShape(withShape.shapeId, MTD_KEY);
        expect(shape.length).toBeGreaterThan(10);
        expect(shape.some((point) => point.stopId !== null)).toBe(true);
      }
    },
  );

  withKey(MTD_KEY)('places every running bus around Champaign-Urbana', async () => {
    const buses = await fetchBusLocations(MTD_KEY);

    for (const bus of buses) {
      expect(distanceMeters(bus.coordinate, CAMPUS_CENTER)).toBeLessThan(30_000);
    }
  });
});

describe('Google Maps', () => {
  withKey(GOOGLE_KEY)('walks from Grainger Library to Siebel Center in a few minutes', async () => {
    const route = await fetchCommuteRoute(
      { origin: GRAINGER_LIBRARY, destination: campusAddress('Siebel Center'), mode: 'walk' },
      GOOGLE_KEY,
    );

    expect(route.minutes).toBeGreaterThanOrEqual(2);
    expect(route.minutes).toBeLessThanOrEqual(20);
    expect(route.segments.length).toBeGreaterThan(0);
    // The end must be Siebel itself, not the middle of campus (the 2026-10-09 bug).
    expect(distanceMeters(route.end, SIEBEL)).toBeLessThan(300);
  });

  withKey(GOOGLE_KEY)('offers MTD buses from the ARC to Siebel on a school morning', async () => {
    const arriveBy = nextWeekdayAt10();
    const route = await fetchCommuteRoute(
      { origin: ARC, destination: campusAddress('Siebel Center'), mode: 'bus', arriveBy },
      GOOGLE_KEY,
    );

    expect(route.options.length).toBeGreaterThan(0);
    for (const option of route.options) {
      const [ride] = option.rides;
      expect(ride.lineShortName || ride.lineName).not.toBe('');
      // Needed to find the bus's live time at that stop from MTD.
      expect(ride.departureStopLocation).not.toBeNull();
      expect(ride.arrivesAt.getTime()).toBeLessThanOrEqual(arriveBy.getTime());
    }
  });

  withKey(GOOGLE_KEY)('finds Siebel Center by name, on campus', async () => {
    const place = await findPlace('Siebel Center for Computer Science', GOOGLE_KEY);

    expect(distanceMeters(place, SIEBEL)).toBeLessThan(300);
  });
});

describe('Gemini', () => {
  withKey(GEMINI_KEY)('guesses what kind of work an MP is and how long it takes', async () => {
    const dueAt = new Date(Date.now() + 3 * 24 * MS_PER_HOUR).toISOString();
    const guesses = await guessWorkloadWithGemini(
      [{ id: 'mp', title: 'MP3: Tetris', course: 'CS 124', dueAt, kind: 'task' }],
      GEMINI_KEY,
    );

    expect(guesses).toHaveLength(1);
    expect(guesses[0].id).toBe('mp');
    expect(guesses[0].minutes).toBeGreaterThan(0);
  });
});
