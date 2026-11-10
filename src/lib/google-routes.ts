import { decodePolyline, type LatLng } from '@/lib/polyline';

const ROUTES_URL = 'https://routes.googleapis.com/directions/v2:computeRoutes';

const FIELD_MASK = [
  'routes.duration',
  'routes.legs.startLocation',
  'routes.legs.endLocation',
  'routes.legs.steps.travelMode',
  'routes.legs.steps.staticDuration',
  'routes.legs.steps.polyline.encodedPolyline',
  'routes.legs.steps.transitDetails.transitLine.name',
  'routes.legs.steps.transitDetails.transitLine.nameShort',
  'routes.legs.steps.transitDetails.transitLine.color',
  'routes.legs.steps.transitDetails.transitLine.textColor',
  'routes.legs.steps.transitDetails.headsign',
  'routes.legs.steps.transitDetails.stopDetails',
].join(',');

type GoogleLocation = { latLng?: { latitude?: number; longitude?: number } };

type GoogleStep = {
  travelMode?: 'WALK' | 'TRANSIT';
  staticDuration?: string;
  polyline?: { encodedPolyline?: string };
  transitDetails?: {
    headsign?: string;
    transitLine?: { name?: string; nameShort?: string; color?: string; textColor?: string };
    stopDetails?: {
      departureStop?: { name?: string; location?: GoogleLocation };
      arrivalStop?: { name?: string };
      departureTime?: string;
      arrivalTime?: string;
    };
  };
};

type GoogleRoute = {
  duration?: string;
  legs?: { startLocation?: GoogleLocation; endLocation?: GoogleLocation; steps?: GoogleStep[] }[];
};

export type ComputeRoutesResponse = {
  routes?: GoogleRoute[];
  error?: { message?: string };
};

export type BusRide = {
  lineShortName: string;
  lineName: string;
  color: string;
  textColor: string;
  headsign: string;
  departureStop: string;
  /** Where the bus is boarded, used to find its live time from MTD. */
  departureStopLocation: LatLng | null;
  arrivalStop: string;
  departsAt: Date;
  arrivesAt: Date;
};

export type RouteSegment = { mode: 'walk' | 'bus'; points: LatLng[]; ride?: BusRide };

export type CommuteRoute = {
  /** Door-to-door time, rounded up to whole minutes. */
  minutes: number;
  start: LatLng;
  end: LatLng;
  segments: RouteSegment[];
  /** Bus rides in order; empty for a walking route. */
  rides: BusRide[];
  /** Minutes of walking before the first bus; 0 for a walking route. */
  walkToFirstStopMinutes: number;
  /**
   * For bus trips, every realistic option Google found (this route is one of them), so you can
   * pick a different bus; empty for walking.
   */
  options: CommuteRoute[];
};

export type RouteRequest = {
  /** An address to look up, or exact coordinates (preferred, since they were already confirmed). */
  origin: string | LatLng;
  destination: string;
  mode: 'walk' | 'bus';
  /** For bus trips: when you need to be there, so Google picks a bus that arrives in time. */
  arriveBy?: Date;
  /** For bus trips: leave at or after this time instead (used after missing the on-time buses). */
  departAt?: Date;
};

/** Lets "Siebel Center" find the campus building instead of something with the same name elsewhere. */
export function campusAddress(building: string): string {
  // An empty building would search for just "University of Illinois" and land mid-campus,
  // giving a fake few-minute walk (a real bug on 2026-10-09). Callers must check first.
  if (building.trim() === '') {
    throw new Error('A class needs a building before its trip can be planned.');
  }
  return building.includes(',') ? building : `${building}, University of Illinois Urbana-Champaign`;
}

/** Google returns durations as seconds with an "s" suffix, like "754s". */
function parseSeconds(duration: string | undefined): number {
  const seconds = parseInt(duration ?? '', 10);
  return Number.isNaN(seconds) ? 0 : seconds;
}

function toLatLng(location: GoogleLocation | undefined): LatLng | null {
  const { latitude, longitude } = location?.latLng ?? {};
  return latitude === undefined || longitude === undefined ? null : { latitude, longitude };
}

function toBusRide(step: GoogleStep): BusRide | undefined {
  const details = step.transitDetails;
  const stops = details?.stopDetails;
  if (stops?.departureTime === undefined || stops.arrivalTime === undefined) {
    return undefined;
  }
  return {
    lineShortName: details?.transitLine?.nameShort ?? '',
    lineName: details?.transitLine?.name ?? 'Bus',
    color: details?.transitLine?.color ?? '#1A73E8',
    textColor: details?.transitLine?.textColor ?? '#FFFFFF',
    headsign: details?.headsign ?? '',
    departureStop: stops.departureStop?.name ?? 'the stop',
    departureStopLocation: toLatLng(stops.departureStop?.location),
    arrivalStop: stops.arrivalStop?.name ?? 'your stop',
    departsAt: new Date(stops.departureTime),
    arrivesAt: new Date(stops.arrivalTime),
  };
}

/** One of Google's routes as the app uses it, or null if it's missing its start or end. */
function parseOneRoute(route: GoogleRoute): CommuteRoute | null {
  const leg = route.legs?.[0];
  const start = toLatLng(leg?.startLocation);
  const end = toLatLng(leg?.endLocation);
  if (leg === undefined || start === null || end === null) {
    return null;
  }

  const segments: RouteSegment[] = [];
  const rides: BusRide[] = [];
  let walkBeforeFirstBusSeconds = 0;
  for (const step of leg.steps ?? []) {
    const ride = step.travelMode === 'TRANSIT' ? toBusRide(step) : undefined;
    if (ride === undefined && rides.length === 0) {
      walkBeforeFirstBusSeconds += parseSeconds(step.staticDuration);
    }
    if (ride !== undefined) {
      rides.push(ride);
    }
    const points = decodePolyline(step.polyline?.encodedPolyline ?? '');
    const mode = ride === undefined ? 'walk' : 'bus';
    const previous = segments.at(-1);
    // Google splits a walk into many turn-by-turn steps; join them into one line.
    if (mode === 'walk' && previous?.mode === 'walk') {
      previous.points.push(...points);
    } else {
      segments.push({ mode, points, ride });
    }
  }

  return {
    minutes: Math.ceil(parseSeconds(route.duration) / 60),
    start,
    end,
    segments,
    rides,
    walkToFirstStopMinutes: rides.length === 0 ? 0 : Math.ceil(walkBeforeFirstBusSeconds / 60),
    options: [],
  };
}

/**
 * Turns Google's response into the parts the app shows: time, rides, and the line on the map.
 * The first route is the main one; every route that uses a bus is kept as an option.
 */
export function parseCommuteRoute(data: ComputeRoutesResponse, destination: string): CommuteRoute {
  const parsed = (data.routes ?? []).map(parseOneRoute);
  const [main] = parsed;
  if (main === undefined || main === null) {
    throw new Error(`Google Maps couldn't find a route to ${destination}.`);
  }
  const options = parsed
    .filter((route): route is CommuteRoute => route !== null && route.rides.length > 0)
    .sort((a, b) => a.rides[0].departsAt.getTime() - b.rides[0].departsAt.getTime());
  return { ...main, options };
}

async function requestRoute(request: RouteRequest, apiKey: string): Promise<CommuteRoute> {
  const response = await fetch(ROUTES_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': FIELD_MASK,
    },
    body: JSON.stringify({
      origin:
        typeof request.origin === 'string'
          ? { address: request.origin }
          : { location: { latLng: request.origin } },
      destination: { address: request.destination },
      ...(request.mode === 'walk'
        ? { travelMode: 'WALK' }
        : {
            travelMode: 'TRANSIT',
            arrivalTime: request.arriveBy?.toISOString(),
            // A departure time in the past means "now"; it still changes the cache key, so the
            // next buses are looked up again every few minutes.
            departureTime:
              request.departAt !== undefined && request.departAt > new Date()
                ? request.departAt.toISOString()
                : undefined,
            // Several buses, like a transit app, rather than only Google's single best guess.
            computeAlternativeRoutes: true,
            transitPreferences: { allowedTravelModes: ['BUS'] },
          }),
    }),
  });
  const data = (await response.json().catch(() => ({}))) as ComputeRoutesResponse;
  if (!response.ok) {
    throw new Error(data.error?.message ?? `Google Maps returned status ${response.status}.`);
  }
  return parseCommuteRoute(data, request.destination);
}

// The Day and Map tabs ask for the same routes; sharing one request keeps the demo key's daily
// limit for real changes. Failed requests are forgotten so "Try again" makes a new one.
const routeCache = new Map<string, Promise<CommuteRoute>>();

export function routeCacheKey(request: RouteRequest): string {
  return JSON.stringify([
    request.origin,
    request.destination,
    request.mode,
    request.arriveBy,
    request.departAt,
  ]);
}

export function fetchCommuteRoute(request: RouteRequest, apiKey: string): Promise<CommuteRoute> {
  const key = routeCacheKey(request);
  const cached = routeCache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const pending = requestRoute(request, apiKey);
  routeCache.set(key, pending);
  pending.catch(() => routeCache.delete(key));
  return pending;
}

export function forgetCommuteRoute(request: RouteRequest): void {
  routeCache.delete(routeCacheKey(request));
}
