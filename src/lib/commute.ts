import type { CommuteRoute } from '@/lib/google-routes';
import { busLeaveTime, type TravelMode, walkingLeaveTime } from '@/lib/schedule';

/**
 * When to leave home to make the first class with this route, or null when a bus route
 * has no bus in it (Google suggests walking the whole way when no bus helps).
 */
export function leaveTimeForRoute(
  mode: TravelMode,
  route: CommuteRoute,
  classStartsAt: Date,
  bufferMinutes: number,
): Date | null {
  if (mode === 'walk') {
    return walkingLeaveTime(classStartsAt, route.minutes, bufferMinutes);
  }
  const firstRide = route.rides[0];
  return firstRide === undefined
    ? null
    : busLeaveTime(firstRide.departsAt, route.walkToFirstStopMinutes);
}

/** "13 Silver" from a ride's short and long names, whichever exist. */
export function busLineLabel(ride: { lineShortName: string; lineName: string }): string {
  return [ride.lineShortName, ride.lineName].filter((part) => part !== '').join(' ');
}

const MS_PER_MINUTE = 60_000;
/** A bus counts as missed once its leave time is more than this far behind. */
export const MISSED_GRACE_MS = MS_PER_MINUTE;

/** When to leave for a bus option, given when its first bus really departs. */
export function optionLeaveAt(option: CommuteRoute, departsAt: Date): Date {
  return busLeaveTime(departsAt, option.walkToFirstStopMinutes);
}

/** True once it's too late to walk to the stop for this departure. */
export function isMissed(leaveAt: Date, now: Date): boolean {
  return leaveAt.getTime() < now.getTime() - MISSED_GRACE_MS;
}

/** What to do after missing every bus that gets you there on time. */
export type MissedChoice =
  | { kind: 'bus'; option: CommuteRoute; arriveAt: Date; walkArriveAt: Date | null }
  | { kind: 'walk'; arriveAt: Date; busArriveAt: Date | null };

/**
 * After missing every on-time bus: the next bus you can still catch or walking, whichever gets
 * you there first. `departsAt` gives a bus's real departure (MTD's live time when it has one).
 * Null when there's neither a bus to catch nor a walking time yet.
 */
export function chooseAfterMissing(
  laterOptions: CommuteRoute[],
  walkMinutes: number | null,
  now: Date,
  departsAt: (option: CommuteRoute) => Date,
): MissedChoice | null {
  const catchable = laterOptions
    .filter((option) => option.rides.length > 0)
    .map((option) => {
      const leaveAt = optionLeaveAt(option, departsAt(option));
      return {
        option,
        leaveAt,
        arriveAt: new Date(leaveAt.getTime() + option.minutes * MS_PER_MINUTE),
      };
    })
    .filter(({ leaveAt }) => !isMissed(leaveAt, now))
    .sort((a, b) => a.arriveAt.getTime() - b.arriveAt.getTime());
  const bus = catchable[0];
  const walkArriveAt =
    walkMinutes === null ? null : new Date(now.getTime() + walkMinutes * MS_PER_MINUTE);
  if (bus !== undefined && (walkArriveAt === null || bus.arriveAt < walkArriveAt)) {
    return { kind: 'bus', option: bus.option, arriveAt: bus.arriveAt, walkArriveAt };
  }
  if (walkArriveAt !== null) {
    return { kind: 'walk', arriveAt: walkArriveAt, busArriveAt: bus?.arriveAt ?? null };
  }
  return null;
}

/**
 * The leave time the Day card shows: the route's leave time, moved earlier for slow walking
 * weather, and "now" if it has passed after missing every on-time bus. Null when a bus route
 * has no bus.
 */
export function shownLeaveAt({
  mode,
  route,
  classStartsAt,
  bufferMinutes,
  extraWalkMinutes,
  leaveNowIfLate,
  now,
}: {
  mode: TravelMode;
  route: CommuteRoute;
  classStartsAt: Date;
  bufferMinutes: number;
  extraWalkMinutes: number;
  leaveNowIfLate: boolean;
  now: Date;
}): Date | null {
  const routeLeaveAt = leaveTimeForRoute(mode, route, classStartsAt, bufferMinutes);
  if (routeLeaveAt === null) {
    return null;
  }
  const planned = new Date(routeLeaveAt.getTime() - extraWalkMinutes * MS_PER_MINUTE);
  return leaveNowIfLate && planned < now ? now : planned;
}
