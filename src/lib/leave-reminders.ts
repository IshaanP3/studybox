import { busLineLabel, leaveTimeForRoute } from '@/lib/commute';
import { formatClockTime } from '@/lib/format';
import { campusAddress, type CommuteRoute, type RouteRequest } from '@/lib/google-routes';
import type { LatLng } from '@/lib/polyline';
import type { TripWeather } from '@/lib/weather';
import {
  arriveByTime,
  atMinutes,
  type ClassDay,
  type ClassMeeting,
  type TravelMode,
} from '@/lib/schedule';

/** The heads-up comes this long before it's time to leave. */
export const HEADS_UP_MINUTES = 10;
const MS_PER_MINUTE = 60_000;

/** One trip to remind about: to a class, from home or from the class before it. */
export type TripLeg = {
  meeting: ClassMeeting;
  classStartsAt: Date;
  origin: string | LatLng;
  from: 'home' | 'class';
};

/** A notification to schedule. */
export type LeaveReminder = { id: string; at: Date; title: string; body: string };

function sameBuilding(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * The trips left on a class day: to the first class from home, then to each later class from
 * the building of the last class before it that has one. Classes that already started, classes
 * in the same building as the one before, and classes without a building are skipped.
 */
export function upcomingLegs(classDay: ClassDay, home: string | LatLng, now: Date): TripLeg[] {
  return classDay.classes.flatMap((meeting, index): TripLeg[] => {
    const classStartsAt = atMinutes(classDay.date, meeting.startMinutes);
    if (classStartsAt <= now || meeting.building.trim() === '') {
      return [];
    }
    const previous = classDay.classes
      .slice(0, index)
      .findLast((earlier) => earlier.building.trim() !== '');
    if (previous === undefined) {
      return [{ meeting, classStartsAt, origin: home, from: 'home' }];
    }
    if (sameBuilding(previous.building, meeting.building)) {
      return [];
    }
    return [{ meeting, classStartsAt, origin: campusAddress(previous.building), from: 'class' }];
  });
}

/** The same request the Day tab makes for this trip, so they share one Google answer. */
export function legRouteRequest(
  leg: TripLeg,
  mode: TravelMode,
  bufferMinutes: number,
): RouteRequest {
  return {
    origin: leg.origin,
    destination: campusAddress(leg.meeting.building),
    mode,
    ...(mode === 'bus' ? { arriveBy: arriveByTime(leg.classStartsAt, bufferMinutes) } : {}),
  };
}

function leaveMs(option: CommuteRoute): number {
  return option.rides[0].departsAt.getTime() - option.walkToFirstStopMinutes * MS_PER_MINUTE;
}

/** A bus that gets you there earlier than this isn't a real choice (a night bus on a holiday). */
export const MAX_EARLY_ARRIVAL_MINUTES = 45;

/**
 * The latest bus you can still catch that gets you there in time, like the Day tab's default.
 * With `arriveBy`, buses that get you there more than 45 minutes early don't count: on a day
 * with almost no service (Thanksgiving), Google's only bus can be hours too early.
 */
export function chooseBusOption(
  route: CommuteRoute,
  now: Date,
  arriveBy?: Date,
): CommuteRoute | null {
  const earliestUseful =
    arriveBy === undefined
      ? Number.NEGATIVE_INFINITY
      : arriveBy.getTime() - MAX_EARLY_ARRIVAL_MINUTES * MS_PER_MINUTE;
  const options = (route.options.length > 0 ? route.options : [route]).filter(
    (option) =>
      option.rides.length > 0 &&
      leaveMs(option) > now.getTime() &&
      leaveMs(option) + option.minutes * MS_PER_MINUTE >= earliestUseful,
  );
  return options.reduce<CommuteRoute | null>(
    (latest, option) => (latest === null || leaveMs(option) > leaveMs(latest) ? option : latest),
    null,
  );
}

/**
 * The heads-up and "leave now" notifications for one trip, leaving out any whose time has
 * passed. For a bus trip, `route` must already be the chosen bus option. Bad weather is
 * mentioned, and for a walk it moves both notifications earlier.
 */
export function remindersForLeg(
  leg: TripLeg,
  mode: TravelMode,
  route: CommuteRoute,
  bufferMinutes: number,
  now: Date,
  weather: TripWeather | null = null,
): LeaveReminder[] {
  const routeLeaveAt = leaveTimeForRoute(mode, route, leg.classStartsAt, bufferMinutes);
  if (routeLeaveAt === null) {
    return [];
  }
  const extraMinutes = mode === 'walk' ? (weather?.extraWalkMinutes ?? 0) : 0;
  const leaveAt = new Date(routeLeaveAt.getTime() - extraMinutes * MS_PER_MINUTE);
  const weatherNote =
    weather === null
      ? ''
      : mode === 'walk'
        ? ` ${weather.label}${extraMinutes > 0 ? `, so leave ${extraMinutes} min early` : ''}. The bus might be better.`
        : ` ${weather.label}.`;
  const { meeting } = leg;
  const ride = mode === 'bus' ? route.rides[0] : undefined;
  const classTime = formatClockTime(leg.classStartsAt);
  const key = `leave-${meeting.id}-${leg.classStartsAt.getTime()}`;

  const headsUpBody =
    ride === undefined
      ? `${route.minutes} min walk to ${meeting.building} for ${classTime}.`
      : `Take the ${busLineLabel(ride)} at ${formatClockTime(ride.departsAt)} from ${ride.departureStop}${
          route.walkToFirstStopMinutes > 0
            ? ` (${route.walkToFirstStopMinutes} min walk to the stop)`
            : ''
        }.`;
  const nowBody =
    ride === undefined
      ? `Walk ${route.minutes} min to ${meeting.building} to make ${classTime}.`
      : route.walkToFirstStopMinutes > 0
        ? `${busLineLabel(ride)} leaves ${ride.departureStop} in ${route.walkToFirstStopMinutes} min, at ${formatClockTime(ride.departsAt)}.`
        : `${busLineLabel(ride)} leaves ${ride.departureStop} now, at ${formatClockTime(ride.departsAt)}.`;

  const reminders: LeaveReminder[] = [
    {
      id: `${key}-heads-up`,
      at: new Date(leaveAt.getTime() - HEADS_UP_MINUTES * MS_PER_MINUTE),
      title: `Leave in ${HEADS_UP_MINUTES} min for ${meeting.name}`,
      body: headsUpBody + weatherNote,
    },
    {
      id: `${key}-now`,
      at: leaveAt,
      title: `Leave now for ${meeting.name}`,
      body: nowBody + weatherNote,
    },
  ];
  return reminders.filter((reminder) => reminder.at > now);
}
