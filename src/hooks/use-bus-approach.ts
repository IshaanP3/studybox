import { useLiveQuery } from '@/hooks/use-live-query';
import { hasMtdKey, useBusStops } from '@/hooks/use-mtd';
import { type BusApproach, busApproach } from '@/lib/bus-approach';
import { type BusDeparture, fetchShape } from '@/lib/mtd';
import type { LatLng } from '@/lib/polyline';

const MTD_API_KEY = process.env.EXPO_PUBLIC_MTD_API_KEY ?? '';

export type ApproachInfo = {
  /** Null while the route is loading, or when the bus or your stop isn't on it. */
  approach: BusApproach | null;
  /** False until MTD is tracking the bus. */
  onTheRoad: boolean;
  /** "Green & Wright": the last stop the bus reached. */
  lastStopName: string | null;
  busLocation: LatLng | null;
  /** Your stop, for centering the map. */
  stopLocation: LatLng | null;
};

/**
 * Where your chosen bus is on its route, from MTD's live departure at your stop (which says
 * where the bus is) and the route's path (which lists its stops in order).
 */
export function useBusApproach(live: BusDeparture | null): ApproachInfo {
  const shapeId = live?.shapeId ?? null;
  const shape = useLiveQuery(hasMtdKey && shapeId !== null ? `shape-${shapeId}` : null, () =>
    fetchShape(shapeId ?? '', MTD_API_KEY),
  );
  const stops = useBusStops();
  const busLocation = live?.isRealTime ? live.vehicleLocation : null;
  const stopId = live?.stopId ?? null;
  const approach =
    shape.status === 'ready' && busLocation !== null && stopId !== null
      ? busApproach(shape.data, busLocation, stopId)
      : null;
  const nameOf = (id: string | null) => {
    if (id === null || stops.status !== 'ready') {
      return null;
    }
    const group = id.split(':')[0];
    return stops.data.find((stop) => stop.id === group)?.name ?? null;
  };
  const stopPoint =
    shape.status === 'ready' && stopId !== null
      ? (shape.data.find((point) => point.stopId === stopId) ?? null)
      : null;
  return {
    approach,
    onTheRoad: busLocation !== null,
    lastStopName: approach?.status === 'coming' ? nameOf(approach.lastStopId) : null,
    busLocation,
    stopLocation:
      stopPoint === null ? null : { latitude: stopPoint.latitude, longitude: stopPoint.longitude },
  };
}
