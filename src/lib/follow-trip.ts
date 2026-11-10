import { busApproach, distanceAlongShape } from '@/lib/bus-approach';
import { busLineLabel, optionLeaveAt } from '@/lib/commute';
import { formatClockTime } from '@/lib/format';
import type { BusRide, CommuteRoute } from '@/lib/google-routes';
import { distanceMeters, type ShapePoint } from '@/lib/mtd';
import type { LatLng } from '@/lib/polyline';

/** A bus trip picked on the Day tab to follow on the Map. */
export type FollowedTrip = {
  route: CommuteRoute;
  className: string;
  building: string;
  classStartsAt: Date;
  /** "You" or "Home": where the trip starts, for the pin on the map. */
  startLabel: string;
};

/** Where you are in the trip: walking to the stop, riding, walking to class, or there. */
export type FollowStage = 'to-stop' | 'on-bus' | 'to-class' | 'arrived';

/** Riding along with the bus: you and it this close together, once it's away from your stop. */
const WITH_BUS_METERS = 60;
const BUS_LEFT_STOP_METERS = 80;
/** This close to where you get off, or to class, counts as there. */
const AT_STOP_METERS = 60;
const AT_CLASS_METERS = 60;
/** A stop this far past a point along the route already counts as passed. */
const PASSED_STOP_METERS = 15;
/** Long after you should have arrived, the trip is over. */
const TRIP_OVER_MS = 30 * 60_000;

/** The ride you board, and the points where you get on and off it. */
export function boardingRide(route: CommuteRoute): {
  ride: BusRide;
  boardAt: LatLng;
  getOffAt: LatLng;
} | null {
  const segment = route.segments.find((part) => part.mode === 'bus');
  const ride = route.rides[0];
  if (segment === undefined || ride === undefined || segment.points.length === 0) {
    return null;
  }
  return {
    ride,
    boardAt: ride.departureStopLocation ?? segment.points[0],
    getOffAt: segment.points[segment.points.length - 1],
  };
}

/** What the trip knows right now, for moving to the next step. */
export type FollowInputs = {
  route: CommuteRoute;
  /** Where you are, or null before the phone knows. */
  position: LatLng | null;
  /** Where your bus is, or null until MTD tracks it. */
  busLocation: LatLng | null;
};

/**
 * The step after `stage`, from where you and the bus are. Steps only move forward: you're on
 * the bus once you're moving with it away from your stop, off it once you're at the stop where
 * you get off, and there once you're at class (from any step, in case you walked instead).
 */
export function advanceStage(stage: FollowStage, { route, position, busLocation }: FollowInputs) {
  if (position === null || stage === 'arrived') {
    return stage;
  }
  if (distanceMeters(position, route.end) <= AT_CLASS_METERS) {
    return 'arrived';
  }
  const trip = boardingRide(route);
  if (trip === null) {
    return stage;
  }
  if (
    stage === 'to-stop' &&
    busLocation !== null &&
    distanceMeters(position, busLocation) <= WITH_BUS_METERS &&
    distanceMeters(busLocation, trip.boardAt) >= BUS_LEFT_STOP_METERS
  ) {
    return 'on-bus';
  }
  if (stage === 'on-bus' && distanceMeters(position, trip.getOffAt) <= AT_STOP_METERS) {
    return 'to-class';
  }
  return stage;
}

/** How many stops are left between `from` and `to` along the bus's path, or null if unknown. */
export function stopsBetween(shape: ShapePoint[], from: LatLng, to: LatLng): number | null {
  const start = distanceAlongShape(shape, from);
  const end = distanceAlongShape(shape, to);
  if (start === null || end === null || end < start) {
    return null;
  }
  return shape.filter(
    (point) =>
      point.stopId !== null &&
      point.distance > start + PASSED_STOP_METERS &&
      point.distance <= end + PASSED_STOP_METERS,
  ).length;
}

/** Where the bus is compared with your stop, as the Day tab's approach line says it. */
export type BusStatus =
  | { kind: 'not-tracked' }
  | { kind: 'on-the-road' }
  | { kind: 'coming'; stopsAway: number }
  | { kind: 'at-stop' }
  | { kind: 'left' };

/** The bus's status from its live position on its path; "on the road" while the path loads. */
export function busStatusFor(
  busLocation: LatLng | null,
  shape: ShapePoint[] | null,
  yourStopId: string | null,
): BusStatus {
  if (busLocation === null) {
    return { kind: 'not-tracked' };
  }
  const approach =
    shape === null || yourStopId === null ? null : busApproach(shape, busLocation, yourStopId);
  switch (approach?.status) {
    case 'coming':
      return { kind: 'coming', stopsAway: approach.stopsAway };
    case 'at-stop':
      return { kind: 'at-stop' };
    case 'passed':
      return { kind: 'left' };
    default:
      return { kind: 'on-the-road' };
  }
}

export type FollowStepInputs = {
  trip: FollowedTrip;
  stage: FollowStage;
  /** When your bus really leaves your stop: MTD's live time, else the schedule. */
  departsAt: Date;
  busStatus: BusStatus;
  /** Stops left before you get off, while riding; null when unknown. */
  stopsLeft: number | null;
  now: Date;
};

/**
 * The step card on the Map: "Walk to Green & Wright · 22 Illini at 9:04 AM · 2 stops away", then
 * "Get off at Siebel Center · 3 stops to go", "Walk to Siebel Center", and "You're here".
 */
export function describeFollowStep({
  trip,
  stage,
  departsAt,
  busStatus,
  stopsLeft,
  now,
}: FollowStepInputs): { title: string; detail: string } {
  const { route, building, className, classStartsAt } = trip;
  const ride = route.rides[0];
  // A late bus makes the whole trip late by the same amount.
  const delayMs = ride === undefined ? 0 : departsAt.getTime() - ride.departsAt.getTime();
  const arriveAt = new Date(optionLeaveAt(route, departsAt).getTime() + route.minutes * 60_000);
  const startsLine = `${className} starts at ${formatClockTime(classStartsAt)}`;

  if (
    stage === 'arrived' ||
    now.getTime() - arriveAt.getTime() > TRIP_OVER_MS ||
    ride === undefined
  ) {
    return { title: `You're at ${building}`, detail: startsLine };
  }
  if (stage === 'to-class') {
    return { title: `Walk to ${building}`, detail: `Arrive about ${formatClockTime(arriveAt)}` };
  }
  const line = busLineLabel(ride);
  if (stage === 'on-bus') {
    const getOffAt = new Date(ride.arrivesAt.getTime() + delayMs);
    const toGo =
      stopsLeft === null ? '' : `${stopsLeft} ${stopsLeft === 1 ? 'stop' : 'stops'} to go · `;
    return {
      title: `Get off at ${ride.arrivalStop}`,
      detail: `${toGo}about ${formatClockTime(getOffAt)}`,
    };
  }
  return {
    title: `Walk to ${ride.departureStop}`,
    detail: `${line} at ${formatClockTime(departsAt)} · ${describeBusStatus(busStatus)}`,
  };
}

function describeBusStatus(status: BusStatus): string {
  switch (status.kind) {
    case 'not-tracked':
      return 'not on the road yet';
    case 'on-the-road':
      return 'on its way';
    case 'coming':
      return `${status.stopsAway} ${status.stopsAway === 1 ? 'stop' : 'stops'} away`;
    case 'at-stop':
      return 'at your stop';
    case 'left':
      return 'already left your stop';
  }
}
