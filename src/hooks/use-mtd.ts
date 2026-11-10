import { useLiveQuery } from '@/hooks/use-live-query';
import { fetchBusLocations, fetchBusStops, fetchDepartures } from '@/lib/mtd';

const MTD_API_KEY = process.env.EXPO_PUBLIC_MTD_API_KEY ?? '';

/** Fresh enough to watch a bus approach, and well under MTD's request budget. */
const LIVE_REFRESH_MS = 30_000;

export const hasMtdKey = MTD_API_KEY !== '';

/** Live bus positions, refreshed every 30 seconds while `enabled` (the Map tab is open). */
export function useBusLocations(enabled: boolean) {
  return useLiveQuery(
    hasMtdKey && enabled ? 'bus-locations' : null,
    () => fetchBusLocations(MTD_API_KEY),
    LIVE_REFRESH_MS,
  );
}

export function useBusStops() {
  return useLiveQuery(hasMtdKey ? 'bus-stops' : null, () => fetchBusStops(MTD_API_KEY));
}

/** Next departures at one stop, refreshed every 30 seconds while it's selected. */
export function useDepartures(stopId: string | null) {
  return useLiveQuery(
    hasMtdKey && stopId !== null ? `departures:${stopId}` : null,
    () => fetchDepartures(stopId ?? '', MTD_API_KEY),
    LIVE_REFRESH_MS,
  );
}
