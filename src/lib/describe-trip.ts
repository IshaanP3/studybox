import type { MessageIcon } from '@/components/status-card';
import type { CommuteRouteState } from '@/hooks/use-commute-route';
import type { CurrentPosition } from '@/hooks/use-current-position';
import { busLineLabel, optionLeaveAt } from '@/lib/commute';
import { formatClockTime } from '@/lib/format';
import type { CommuteRoute } from '@/lib/google-routes';
import type { ClassMeeting, PlannerSettings, TravelMode } from '@/lib/schedule';
import type { TripWeather } from '@/lib/weather';

export const ONE_MINUTE_MS = 60_000;

/** What bad weather means for walking, and the bus that would get you there instead. */
export const WEATHER_ICONS: Record<TripWeather['kind'], MessageIcon> = {
  rain: 'cloud.rain',
  snow: 'cloud.snow',
  ice: 'cloud.sleet',
  cold: 'thermometer.snowflake',
};

/**
 * What bad weather means for walking, as one line ("Leave 8 min earlier, or take the 22 Illini
 * at 9:12 AM.") and the full explanation behind it.
 */
export function describeWeatherAdvice(
  weather: TripWeather,
  bus: CommuteRoute | null,
  variant: 'morning' | 'next-class',
): { line: string; details: string } {
  const extra = weather.extraWalkMinutes;
  const slower =
    extra > 0
      ? `Walking takes about ${extra} min longer ${weather.inWords}, so you'll leave ${extra} min earlier${variant === 'morning' ? ' and wake up earlier too' : ''}.`
      : `That's a rough walk ${weather.inWords}.`;
  const leaveEarlier = extra > 0 ? `Leave ${extra} min earlier` : '';
  if (bus === null) {
    return {
      line: extra > 0 ? `${leaveEarlier} and bundle up.` : 'Bundle up: no bus helps on this trip.',
      details: `${slower} No bus helps on this trip.`,
    };
  }
  const ride = bus.rides[0];
  const arriveAt = new Date(
    optionLeaveAt(bus, ride.departsAt).getTime() + bus.minutes * ONE_MINUTE_MS,
  );
  const takeBus = `take the ${busLineLabel(ride)} at ${formatClockTime(ride.departsAt)}`;
  return {
    line: extra > 0 ? `${leaveEarlier}, or ${takeBus}.` : `Or ${takeBus}.`,
    details: `${slower} The bus leaves from ${ride.departureStop} and gets you there by ${formatClockTime(arriveAt)}.`,
  };
}

/** "4 min late", "just in time", or "2 min early" compared with when class starts. */
export function describeLateness(arriveAt: Date, classStartsAt: Date): string {
  const minutes = Math.round((arriveAt.getTime() - classStartsAt.getTime()) / ONE_MINUTE_MS);
  if (minutes > 0) {
    return `${minutes} min late`;
  }
  return minutes === 0 ? 'just in time' : `${-minutes} min early`;
}

/** One-line summary under each Walk/Bus choice. */
export function describeOption(mode: TravelMode, routeState: CommuteRouteState): string {
  if (routeState.status === 'loading') {
    return 'Checking…';
  }
  if (routeState.status !== 'ready') {
    return 'Unavailable';
  }
  if (mode === 'walk') {
    return `${routeState.route.minutes} min`;
  }
  const count = routeState.route.options.length;
  return count === 0 ? 'No bus helps' : `${count} ${count === 1 ? 'option' : 'options'}`;
}

/** "in 12 min", "in 1 hr 5 min", or "now" for a time that has come. */
export function timeUntil(time: Date, now: Date): string {
  const minutes = Math.ceil((time.getTime() - now.getTime()) / ONE_MINUTE_MS);
  if (minutes <= 0) {
    return 'now';
  }
  const hours = Math.floor(minutes / 60);
  return hours === 0 ? `in ${minutes} min` : `in ${hours} hr ${minutes % 60} min`;
}

/** Whole minutes from now until `time`, rounded up; 0 or less once it has come. */
export function minutesUntil(time: Date, now: Date): number {
  return Math.ceil((time.getTime() - now.getTime()) / ONE_MINUTE_MS);
}

/** Where a between-classes trip starts, and why if it isn't where you are. */
export function describeStart(
  fromCurrentLocation: boolean,
  positionStatus: CurrentPosition['status'],
): string {
  if (fromCurrentLocation) {
    return 'Planned from where you are now.';
  }
  return positionStatus === 'denied'
    ? 'Planned from home, since location is off. Turn it on for Expo Go in iPhone Settings to plan from where you are.'
    : 'Planned from home until your location is found.';
}

export function describeTrip(
  mode: TravelMode,
  route: CommuteRoute,
  meeting: ClassMeeting,
  settings: PlannerSettings,
): string {
  const ride = route.rides[0];
  if (mode === 'walk' || ride === undefined) {
    return `${route.minutes} min walk to ${meeting.building}, arriving ${settings.bufferMinutes} min early.`;
  }
  const walkToStop =
    route.walkToFirstStopMinutes > 0 ? `Walk ${route.walkToFirstStopMinutes} min to ` : 'Go to ';
  const extraBuses = route.rides.length - 1;
  const transfers =
    extraBuses > 0 ? `, then ${extraBuses} more ${extraBuses === 1 ? 'bus' : 'buses'}` : '';
  return `${walkToStop}${ride.departureStop} and take the ${busLineLabel(ride)} at ${formatClockTime(ride.departsAt)}. Get off at ${ride.arrivalStop}${transfers}.`;
}
