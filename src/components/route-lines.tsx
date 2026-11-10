import { Marker, Polyline } from 'react-native-maps';

import { useTheme } from '@/hooks/use-theme';
import type { CommuteRoute } from '@/lib/google-routes';

type RouteLinesProps = {
  route: CommuteRoute;
  startLabel: string;
  endLabel: string;
};

/**
 * A trip drawn on a map with solid lines: walking parts in the accent color, bus parts a little
 * thicker in the bus route's own color, and a pin at each end.
 */
export function RouteLines({ route, startLabel, endLabel }: RouteLinesProps) {
  const theme = useTheme();
  return (
    <>
      {route.segments.map((segment, index) => (
        <Polyline
          key={index}
          coordinates={segment.points}
          strokeWidth={segment.mode === 'bus' ? 7 : 5}
          strokeColor={
            segment.mode === 'bus' ? (segment.ride?.color ?? theme.accent) : theme.accent
          }
          lineJoin="round"
          lineCap="round"
        />
      ))}
      <Marker coordinate={route.start} title={startLabel} pinColor={theme.accent} />
      <Marker coordinate={route.end} title={endLabel} />
    </>
  );
}
