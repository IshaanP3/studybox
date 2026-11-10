import { useLiveQuery } from '@/hooks/use-live-query';
import { hasMtdKey, useBusStops } from '@/hooks/use-mtd';
import type { BusRide, CommuteRoute } from '@/lib/google-routes';
import { type BusDeparture, fetchDepartures, matchDeparture, nearestStops } from '@/lib/mtd';

const MTD_API_KEY = process.env.EXPO_PUBLIC_MTD_API_KEY ?? '';

/** Live times only matter for buses leaving soon; MTD doesn't track buses hours ahead. */
const LIVE_WINDOW_MS = 60 * 60_000;
/** Google and MTD place the same stop a few meters apart. */
const SAME_STOP_METERS = 80;
/** How often live times are re-checked, so the Day card's countdown follows MTD. */
const LIVE_REFRESH_MS = 15_000;

/**
 * Live MTD departure times for the first bus of each option leaving within the hour.
 * Returns a lookup: give it a ride, get its live departure (or null if not tracked).
 */
export function useLiveRides(
  options: CommuteRoute[],
  now: Date,
): (ride: BusRide) => BusDeparture | null {
  const stops = useBusStops();
  const soon = options
    .map((option) => option.rides[0])
    .filter(
      (ride) =>
        ride.departureStopLocation !== null &&
        ride.departsAt.getTime() - now.getTime() < LIVE_WINDOW_MS &&
        ride.departsAt.getTime() > now.getTime() - 5 * 60_000,
    );

  // Each ride's MTD stop, found by location since Google and MTD name stops differently.
  const stopIdFor = (ride: BusRide): string | null => {
    if (stops.status !== 'ready' || ride.departureStopLocation === null) {
      return null;
    }
    return nearestStops(stops.data, ride.departureStopLocation, SAME_STOP_METERS, 1)[0]?.id ?? null;
  };
  const stopIds = [
    ...new Set(soon.map(stopIdFor).filter((id): id is string => id !== null)),
  ].sort();

  const departures = useLiveQuery(
    hasMtdKey && stopIds.length > 0 ? `live-rides:${stopIds.join(',')}` : null,
    async () => {
      // One stop failing (MTD errors on some stops) shouldn't hide live times for the others.
      const byStop = await Promise.all(
        stopIds.map(
          async (id) =>
            [id, await fetchDepartures(id, MTD_API_KEY).catch((): BusDeparture[] => [])] as const,
        ),
      );
      return new Map(byStop);
    },
    LIVE_REFRESH_MS,
  );

  return (ride) => {
    const stopId = stopIdFor(ride);
    if (departures.status !== 'ready' || stopId === null) {
      return null;
    }
    return matchDeparture(ride, departures.data.get(stopId) ?? []);
  };
}
