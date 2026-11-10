import { useState } from 'react';

import { useLiveQuery } from '@/hooks/use-live-query';
import { useLiveRides } from '@/hooks/use-live-rides';
import { hasMtdKey } from '@/hooks/use-mtd';
import type { CommuteRoute } from '@/lib/google-routes';
import { fetchShape, type ShapePoint } from '@/lib/mtd';
import type { LatLng } from '@/lib/polyline';

const MTD_API_KEY = process.env.EXPO_PUBLIC_MTD_API_KEY ?? '';

/** What MTD says about one bus once it's tracking it, kept for the rest of the ride. */
type TrackedBus = {
  routeKey: string;
  vehicleId: string;
  shapeId: string;
  stopId: string;
  /** MTD's last live time for it at your stop. */
  departsAt: Date | null;
};

export type FollowedBus = {
  /** When the bus really leaves your stop: MTD's live time, else the schedule. */
  departsAt: Date;
  /** Which bus it is, once MTD is tracking it, for finding it among the buses on the map. */
  vehicleId: string | null;
  /** Where it is from your stop's live departures, until it has left the stop. */
  liveLocation: LatLng | null;
  /** The path it drives, with its stops in order, once known. */
  shape: ShapePoint[] | null;
  /** Your stop's MTD ID, once known. */
  stopId: string | null;
};

/**
 * The bus you're following, from MTD's live departures at your stop. Those stop listing the
 * bus a few minutes after it leaves, so which bus it is and its path are kept for the ride.
 */
export function useFollowedBus(route: CommuteRoute | null, now: Date): FollowedBus {
  const liveFor = useLiveRides(route === null ? [] : [route], now);
  const ride = route?.rides[0];
  const live = ride === undefined ? null : liveFor(ride);
  const routeKey = ride === undefined ? '' : `${ride.lineShortName}@${ride.departsAt.getTime()}`;

  const liveDepartsAt = live?.isRealTime ? live.expectedAt : null;
  const [tracked, setTracked] = useState<TrackedBus | null>(null);
  if (
    live?.vehicleId &&
    live.shapeId &&
    live.stopId &&
    (tracked?.routeKey !== routeKey ||
      tracked.vehicleId !== live.vehicleId ||
      tracked.departsAt?.getTime() !== liveDepartsAt?.getTime())
  ) {
    setTracked({
      routeKey,
      vehicleId: live.vehicleId,
      shapeId: live.shapeId,
      stopId: live.stopId,
      departsAt: liveDepartsAt,
    });
  }
  const current = tracked?.routeKey === routeKey ? tracked : null;

  const shape = useLiveQuery(
    hasMtdKey && current !== null ? `shape-${current.shapeId}` : null,
    () => fetchShape(current?.shapeId ?? '', MTD_API_KEY),
  );
  return {
    departsAt: liveDepartsAt ?? current?.departsAt ?? ride?.departsAt ?? now,
    vehicleId: current?.vehicleId ?? null,
    liveLocation: live?.isRealTime ? live.vehicleLocation : null,
    shape: shape.status === 'ready' ? shape.data : null,
    stopId: current?.stopId ?? null,
  };
}
