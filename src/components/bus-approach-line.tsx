import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useBusApproach } from '@/hooks/use-bus-approach';
import { useTheme } from '@/hooks/use-theme';
import { busLineLabel } from '@/lib/commute';
import type { BusRide } from '@/lib/google-routes';
import type { BusDeparture } from '@/lib/mtd';

/** Shown once the bus is leaving within this long. */
const SHOW_WITHIN_MS = 30 * 60_000;

/**
 * "22 Illini is 2 stops away · at Green & Wright", from MTD's live bus position. Tapping it opens
 * the Map with that bus highlighted, centered between the bus and your stop.
 */
export function BusApproachLine({
  ride,
  live,
  now,
}: {
  ride: BusRide;
  live: BusDeparture | null;
  now: Date;
}) {
  const theme = useTheme();
  const info = useBusApproach(live);
  const leavesIn = ride.departsAt.getTime() - now.getTime();
  if (leavesIn > SHOW_WITHIN_MS || leavesIn < -60_000) {
    return null;
  }
  const line = busLineLabel(ride);
  let text: string | null = null;
  if (!info.onTheRoad) {
    text = `${line}: not on the road yet`;
  } else if (info.approach?.status === 'coming') {
    const { stopsAway } = info.approach;
    text = `${line} is ${stopsAway} ${stopsAway === 1 ? 'stop' : 'stops'} away${
      info.lastStopName === null ? '' : ` · at ${info.lastStopName}`
    }`;
  } else if (info.approach?.status === 'at-stop') {
    text = `${line} is at your stop`;
  } else if (info.approach?.status === 'passed') {
    text = `${line} has left your stop`;
  }
  if (text === null) {
    return null; // Still loading the route, or the bus isn't on it.
  }
  const canShowOnMap = info.busLocation !== null && Boolean(live?.vehicleId);
  return (
    <Pressable
      onPress={() => {
        if (canShowOnMap && info.busLocation !== null) {
          router.navigate({
            pathname: '/map',
            params: {
              focusVehicle: live?.vehicleId ?? '',
              stopLat: String(info.stopLocation?.latitude ?? info.busLocation.latitude),
              stopLng: String(info.stopLocation?.longitude ?? info.busLocation.longitude),
            },
          });
        }
      }}
      disabled={!canShowOnMap}
      accessibilityRole={canShowOnMap ? 'link' : 'text'}
      accessibilityHint={canShowOnMap ? 'Shows the bus on the map' : undefined}
      accessibilityLiveRegion="polite"
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <SymbolView name="location.fill" size={14} tintColor={theme.textSecondary} />
      <ThemedText type="small" style={[styles.text, { color: theme.text }]}>
        {text}
      </ThemedText>
      {canShowOnMap && (
        <SymbolView name="chevron.right" size={12} tintColor={theme.textSecondary} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    minHeight: 32,
  },
  text: {
    flexShrink: 1,
  },
  pressed: {
    opacity: 0.6,
  },
});
