import type { LatLng } from '@/lib/polyline';

const MTD_API_URL = 'https://api.mtd.dev';
const DEFAULT_ROUTE_COLOR = '#5B6270';
const EARTH_RADIUS_METERS = 6_371_000;

// Shapes of the MTD API v3 responses, as observed from the live API (https://mtd.dev/reference).
type MtdCoordinates = { latitude?: number | string; longitude?: number | string } | null;
type MtdRoute = {
  shortName?: string | null;
  longName?: string | null;
  color?: string | null;
  textColor?: string | null;
} | null;
type MtdVehicleLocation = {
  vehicleId?: string;
  location?: MtdCoordinates;
  trip?: { headsign?: string } | null;
  route?: MtdRoute;
};
type MtdStopGroup = { stopId?: string; name?: string; location?: MtdCoordinates };
type MtdDeparture = {
  uniqueId?: string;
  /** The exact stop point, like "IU:1". */
  stopId?: string | null;
  vehicleId?: string | null;
  /** Where the bus doing this trip is right now. */
  location?: MtdCoordinates;
  /** The route's drawn path, with its stops in order. */
  shapeId?: string | null;
  headsign?: string | null;
  minutesTillDeparture?: number | string;
  isRealTime?: boolean;
  scheduledDeparture?: string | null;
  estimatedDeparture?: string | null;
  route?: MtdRoute;
};
type MtdResponse<T> = { result?: T | null; error?: { message?: string } | null };

export type RouteStyle = {
  shortName: string;
  name: string;
  color: string;
  textColor: string;
};

export type BusLocation = RouteStyle & { vehicleId: string; coordinate: LatLng; headsign: string };
export type BusStop = { id: string; name: string; coordinate: LatLng };
export type BusDeparture = RouteStyle & {
  id: string;
  headsign: string;
  minutes: number;
  isRealTime: boolean;
  /** When it's expected to leave (live estimate if tracked) and when it was scheduled to. */
  expectedAt: Date | null;
  scheduledAt: Date | null;
  /** The exact stop point it leaves from, like "IU:1". */
  stopId: string | null;
  /** The bus doing this trip, and where it is now (null until MTD is tracking it). */
  vehicleId: string | null;
  vehicleLocation: LatLng | null;
  shapeId: string | null;
};

/** MTD sends colors as bare hex like "cccccc". */
export function hexColor(color: string | null | undefined, fallback: string): string {
  return color !== null && color !== undefined && /^[0-9a-f]{6}$/i.test(color)
    ? `#${color}`
    : fallback;
}

function toCoordinate(location: MtdCoordinates | undefined): LatLng | null {
  const latitude = Number(location?.latitude);
  const longitude = Number(location?.longitude);
  return Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude } : null;
}

function toRouteStyle(route: MtdRoute | undefined): RouteStyle {
  return {
    shortName: route?.shortName ?? '',
    name: route?.longName ?? 'Bus',
    color: hexColor(route?.color, DEFAULT_ROUTE_COLOR),
    textColor: hexColor(route?.textColor, '#FFFFFF'),
  };
}

async function mtdGet<T>(path: string, apiKey: string): Promise<T> {
  const response = await fetch(`${MTD_API_URL}${path}`, { headers: { 'X-ApiKey': apiKey } });
  const body = (await response.json().catch(() => ({}))) as MtdResponse<T>;
  if (!response.ok || body.result === null || body.result === undefined) {
    throw new Error(body.error?.message ?? `MTD returned status ${response.status}.`);
  }
  return body.result;
}

/** Buses currently driving a route. Parked buses report no route, so they are left out. */
export async function fetchBusLocations(apiKey: string): Promise<BusLocation[]> {
  const vehicles = await mtdGet<MtdVehicleLocation[]>('/vehicles/locations', apiKey);
  return vehicles.flatMap((vehicle) => {
    const coordinate = toCoordinate(vehicle.location);
    if (vehicle.route === null || vehicle.route === undefined || coordinate === null) {
      return [];
    }
    return [
      {
        ...toRouteStyle(vehicle.route),
        vehicleId: vehicle.vehicleId ?? '',
        coordinate,
        headsign: vehicle.trip?.headsign ?? '',
      },
    ];
  });
}

// All ~1,000 stops come in one large response that rarely changes, so it's fetched once per launch.
let stopsRequest: Promise<BusStop[]> | null = null;

export function fetchBusStops(apiKey: string): Promise<BusStop[]> {
  if (stopsRequest === null) {
    stopsRequest = mtdGet<MtdStopGroup[]>('/stops', apiKey).then((groups) =>
      groups.flatMap((group) => {
        const coordinate = toCoordinate(group.location);
        return group.stopId === undefined || coordinate === null
          ? []
          : [{ id: group.stopId, name: group.name ?? group.stopId, coordinate }];
      }),
    );
    stopsRequest.catch(() => {
      stopsRequest = null;
    });
  }
  return stopsRequest;
}

export async function fetchDepartures(stopId: string, apiKey: string): Promise<BusDeparture[]> {
  const departures = await mtdGet<MtdDeparture[]>(
    `/stops/${encodeURIComponent(stopId)}/departures`,
    apiKey,
  );
  return departures.map((departure, index) => ({
    ...toRouteStyle(departure.route),
    id: departure.uniqueId ?? String(index),
    headsign: departure.headsign ?? '',
    minutes: Number(departure.minutesTillDeparture) || 0,
    isRealTime: departure.isRealTime ?? false,
    expectedAt: toDate(departure.estimatedDeparture ?? departure.scheduledDeparture),
    scheduledAt: toDate(departure.scheduledDeparture),
    stopId: departure.stopId ?? null,
    vehicleId: departure.vehicleId ?? null,
    vehicleLocation: toCoordinate(departure.location),
    shapeId: departure.shapeId ?? null,
  }));
}

function toDate(value: string | null | undefined): Date | null {
  const date = value ? new Date(value) : null;
  return date !== null && !Number.isNaN(date.getTime()) ? date : null;
}

/** How close a departure's time must be to the planned bus to count as the same trip. */
const SAME_TRIP_WINDOW_MS = 15 * 60_000;

/**
 * Finds MTD's live departure for a bus Google planned: the same route (by number or name) at
 * that stop, closest to the planned time. Null when MTD has nothing that matches.
 */
export function matchDeparture(
  ride: { lineShortName: string; lineName: string; departsAt: Date },
  departures: BusDeparture[],
): BusDeparture | null {
  const sameRoute = (departure: BusDeparture) =>
    (ride.lineShortName !== '' && departure.shortName === ride.lineShortName) ||
    departure.name.toLowerCase() === ride.lineName.toLowerCase();
  const gap = (departure: BusDeparture) =>
    Math.abs(
      (departure.scheduledAt ?? departure.expectedAt ?? new Date(0)).getTime() -
        ride.departsAt.getTime(),
    );
  return (
    departures
      .filter((departure) => sameRoute(departure) && gap(departure) <= SAME_TRIP_WINDOW_MS)
      .sort((a, b) => gap(a) - gap(b))[0] ?? null
  );
}

/** Straight-line distance in meters (haversine), plenty accurate across a town. */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRadians(b.latitude - a.latitude);
  const dLon = toRadians(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.latitude)) * Math.cos(toRadians(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(h));
}

/** The closest stops to a point, nearest first. */
export function nearestStops(
  stops: BusStop[],
  center: LatLng,
  radiusMeters: number,
  limit: number,
): BusStop[] {
  return stops
    .map((stop) => ({ stop, distance: distanceMeters(stop.coordinate, center) }))
    .filter(({ distance }) => distance <= radiusMeters)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, limit)
    .map(({ stop }) => stop);
}

type MtdShape = {
  shapePoints?: {
    sequence?: number;
    coordinates?: MtdCoordinates;
    distanceTraveled?: number | string;
    stopId?: string | null;
  }[];
};

/** A point along a route's path; points at stops carry the stop's ID. */
export type ShapePoint = LatLng & { distance: number; stopId: string | null };

// A route's path doesn't change during the day, so each one is fetched once per launch.
const shapeRequests = new Map<string, Promise<ShapePoint[]>>();

/** The path a trip drives, in order, with the distance traveled at each point. */
export function fetchShape(shapeId: string, apiKey: string): Promise<ShapePoint[]> {
  const cached = shapeRequests.get(shapeId);
  if (cached !== undefined) {
    return cached;
  }
  const request = mtdGet<MtdShape>(`/shapes/${encodeURIComponent(shapeId)}`, apiKey).then((shape) =>
    [...(shape.shapePoints ?? [])]
      .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0))
      .flatMap((point) => {
        const coordinate = toCoordinate(point.coordinates);
        const distance = Number(point.distanceTraveled);
        return coordinate === null || !Number.isFinite(distance)
          ? []
          : [{ ...coordinate, distance, stopId: point.stopId ?? null }];
      }),
  );
  shapeRequests.set(shapeId, request);
  request.catch(() => shapeRequests.delete(shapeId));
  return request;
}
