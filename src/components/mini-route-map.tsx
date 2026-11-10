import { useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import MapView from 'react-native-maps';

import { RouteLines } from '@/components/route-lines';
import { Spacing } from '@/constants/theme';
import type { CommuteRoute } from '@/lib/google-routes';

const MAP_HEIGHT = 170;
const EDGE_PADDING = { top: 36, right: 36, bottom: 36, left: 36 };

/** A small, still map of a trip for the Day card; tapping the card opens the full Map tab. */
export function MiniRouteMap({
  route,
  startLabel,
  endLabel,
}: {
  route: CommuteRoute;
  startLabel: string;
  endLabel: string;
}) {
  const mapRef = useRef<MapView>(null);
  const frame = () =>
    mapRef.current?.fitToCoordinates(
      route.segments.flatMap((segment) => segment.points),
      { edgePadding: EDGE_PADDING, animated: false },
    );

  return (
    <View style={styles.frame} pointerEvents="none">
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        onMapReady={frame}
        onLayout={frame}
        showsUserLocation
        showsPointsOfInterests={false}
        scrollEnabled={false}
        zoomEnabled={false}
        rotateEnabled={false}
        pitchEnabled={false}>
        <RouteLines route={route} startLabel={startLabel} endLabel={endLabel} />
      </MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    height: MAP_HEIGHT,
    borderRadius: Spacing.three,
    overflow: 'hidden',
  },
});
