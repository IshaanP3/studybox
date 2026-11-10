import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

import type { LatLng } from '@/lib/polyline';

/** Re-plan only after moving about a block, so small steps don't use up route requests. */
const MOVE_THRESHOLD_METERS = 120;
/** Three decimal places is roughly 100 m, the same scale as the threshold. */
const ROUNDING = 1000;

export type CurrentPosition =
  { status: 'loading' } | { status: 'denied' } | { status: 'ready'; coordinate: LatLng };

function rounded(coords: { latitude: number; longitude: number }): LatLng {
  return {
    latitude: Math.round(coords.latitude * ROUNDING) / ROUNDING,
    longitude: Math.round(coords.longitude * ROUNDING) / ROUNDING,
  };
}

/** Where the phone is, updated as it moves, while `enabled` (only between classes). */
export function useCurrentPosition(enabled: boolean): CurrentPosition {
  const [position, setPosition] = useState<CurrentPosition>({ status: 'loading' });

  useEffect(() => {
    if (!enabled) {
      return;
    }
    let subscription: Location.LocationSubscription | null = null;
    let cancelled = false;

    (async () => {
      const { granted } = await Location.requestForegroundPermissionsAsync();
      if (cancelled) {
        return;
      }
      if (!granted) {
        setPosition({ status: 'denied' });
        return;
      }
      subscription = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Balanced, distanceInterval: MOVE_THRESHOLD_METERS },
        ({ coords }) => !cancelled && setPosition({ status: 'ready', coordinate: rounded(coords) }),
      );
      if (cancelled) {
        subscription.remove();
      }
    })().catch(() => !cancelled && setPosition({ status: 'denied' }));

    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, [enabled]);

  return position;
}
