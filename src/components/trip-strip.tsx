import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { WalkingFigure } from '@/components/walking-figure';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const TRAVELER_SIZE = 26;
/** One trip across the strip; the bus is quicker than walking, like in real life. */
const TRIP_MS = { walk: 4200, bus: 2600 } as const;
/** A short rest at the far end before starting over. */
const PAUSE_MS = 700;

type TripStripProps = {
  /** Where the trip starts: home (before the first class) or where you are (between classes). */
  start: 'home' | 'here';
  mode: 'walk' | 'bus';
  minutes: number;
  destination: string;
};

/**
 * Home (or a pin for where you are) on the left, the class building on the right, and a little walker (or bus) that keeps
 * making the trip along the dotted path between them.
 */
export function TripStrip({ start, mode, minutes, destination }: TripStripProps) {
  const theme = useTheme();
  const [trackWidth, setTrackWidth] = useState(0);
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = 0;
    progress.value = withRepeat(
      withSequence(
        withTiming(1, { duration: TRIP_MS[mode], easing: Easing.inOut(Easing.quad) }),
        withTiming(1, { duration: PAUSE_MS }),
        withTiming(0, { duration: 0 }),
      ),
      -1,
    );
  }, [mode, progress]);

  const travelerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: progress.value * Math.max(trackWidth - TRAVELER_SIZE, 0) }],
  }));

  const measure = (event: LayoutChangeEvent) => setTrackWidth(event.nativeEvent.layout.width);

  return (
    <View
      style={styles.container}
      accessible
      accessibilityLabel={`${minutes} minute ${mode === 'walk' ? 'walk' : 'bus ride'} from ${start === 'home' ? 'home' : 'where you are'} to ${destination}`}>
      <SymbolView
        name={start === 'home' ? 'house.fill' : 'mappin.circle.fill'}
        size={22}
        tintColor={theme.textSecondary}
      />
      <View style={styles.track} onLayout={measure}>
        <View style={[styles.path, { borderColor: theme.border }]} />
        <Animated.View style={[styles.traveler, travelerStyle]}>
          {mode === 'walk' ? (
            <WalkingFigure color={theme.text} size={TRAVELER_SIZE} />
          ) : (
            <SymbolView name="bus.fill" size={TRAVELER_SIZE} tintColor={theme.text} />
          )}
        </Animated.View>
      </View>
      <SymbolView name="building.columns.fill" size={22} tintColor={theme.textSecondary} />
      <ThemedText type="smallBold" style={styles.minutes}>
        {minutes} min
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 40,
  },
  track: {
    flex: 1,
    height: TRAVELER_SIZE + 6,
    justifyContent: 'center',
  },
  path: {
    borderTopWidth: 2,
    borderStyle: 'dashed',
    marginHorizontal: TRAVELER_SIZE / 2,
  },
  traveler: {
    position: 'absolute',
    left: 0,
    width: TRAVELER_SIZE,
    alignItems: 'center',
  },
  minutes: {
    minWidth: 48,
    textAlign: 'right',
  },
});
