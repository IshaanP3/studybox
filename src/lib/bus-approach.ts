import type { ShapePoint } from '@/lib/mtd';
import type { LatLng } from '@/lib/polyline';

/** A bus farther than this from its route isn't really on it (a GPS jump, or between trips). */
const MAX_OFF_ROUTE_METERS = 200;
/** Within this distance of your stop, the bus is there. */
const AT_STOP_METERS = 40;
/** A stop the bus is within this distance past counts as already reached. */
const PASSED_STOP_METERS = 15;
const METERS_PER_DEGREE_LATITUDE = 110_540;
const METERS_PER_DEGREE_LONGITUDE_AT_EQUATOR = 111_320;

/** Where the bus is, compared with your stop. */
export type BusApproach =
  | { status: 'coming'; stopsAway: number; lastStopId: string | null }
  | { status: 'at-stop' }
  | { status: 'passed' };

/** Flat x/y meters around `origin`, accurate enough across a town. */
function toMeters(point: LatLng, origin: LatLng): { x: number; y: number } {
  const longitudeScale =
    METERS_PER_DEGREE_LONGITUDE_AT_EQUATOR * Math.cos((origin.latitude * Math.PI) / 180);
  return {
    x: (point.longitude - origin.longitude) * longitudeScale,
    y: (point.latitude - origin.latitude) * METERS_PER_DEGREE_LATITUDE,
  };
}

/**
 * How far along the route a point is, in the shape's distance units (meters), by projecting it
 * onto the nearest stretch of the route. Null when it's too far from the route to count.
 */
export function distanceAlongShape(shape: ShapePoint[], point: LatLng): number | null {
  let nearest = Infinity;
  let along: number | null = null;
  for (let index = 0; index < shape.length - 1; index++) {
    const start = shape[index];
    const end = shape[index + 1];
    const a = toMeters(start, point);
    const b = toMeters(end, point);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    // How far along this stretch the closest spot is (0 = its start, 1 = its end).
    const t =
      lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, -(a.x * dx + a.y * dy) / lengthSquared));
    const offRoute = Math.hypot(a.x + t * dx, a.y + t * dy);
    if (offRoute < nearest) {
      nearest = offRoute;
      along = start.distance + t * (end.distance - start.distance);
    }
  }
  return nearest <= MAX_OFF_ROUTE_METERS ? along : null;
}

function stopGroup(stopId: string): string {
  return stopId.split(':')[0];
}

/**
 * How many stops away the bus is from your stop (counting yours), and the last stop it reached.
 * Null when your stop isn't on its route or the bus isn't on the route.
 */
export function busApproach(
  shape: ShapePoint[],
  busLocation: LatLng,
  yourStopId: string,
): BusApproach | null {
  const busAlong = distanceAlongShape(shape, busLocation);
  if (busAlong === null) {
    return null;
  }
  const stops = shape.filter(
    (point): point is ShapePoint & { stopId: string } => point.stopId !== null,
  );
  const matches = (point: { stopId: string }) =>
    point.stopId === yourStopId || stopGroup(point.stopId) === stopGroup(yourStopId);
  // On a route that loops past your stop twice, use the next time it comes by.
  const yours =
    stops.find((point) => matches(point) && point.distance >= busAlong - AT_STOP_METERS) ??
    stops.find(matches);
  if (yours === undefined) {
    return null;
  }
  if (Math.abs(busAlong - yours.distance) <= AT_STOP_METERS) {
    return { status: 'at-stop' };
  }
  if (busAlong > yours.distance) {
    return { status: 'passed' };
  }
  const reached = busAlong + PASSED_STOP_METERS;
  const ahead = stops.filter(
    (point) => point.distance > reached && point.distance <= yours.distance,
  );
  const behind = stops.filter((point) => point.distance <= reached);
  return {
    status: 'coming',
    stopsAway: Math.max(1, ahead.length),
    lastStopId: behind.at(-1)?.stopId ?? null,
  };
}
