import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { useBackgroundArt } from '@/hooks/use-theme';

/** Where each glow sits (as a fraction of the screen) and how far and slowly it drifts. */
const GLOWS = [
  { x: -0.25, y: -0.1, size: 1.1, driftX: 10, driftY: 15, seconds: 40 },
  { x: 0.45, y: 0.3, size: 0.95, driftX: -12, driftY: 10, seconds: 50 },
  { x: -0.1, y: 0.7, size: 1.0, driftX: 15, driftY: -12, seconds: 60 },
] as const;

function Glow({ color, index }: { color: string; index: number }) {
  const { width, height } = useWindowDimensions();
  const glow = GLOWS[index];
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withRepeat(
      withTiming(1, { duration: glow.seconds * 1000, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
  }, [glow.seconds, progress]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: glow.driftX * progress.value },
      { translateY: glow.driftY * progress.value },
    ],
  }));

  const size = width * glow.size;
  return (
    <Animated.View
      style={[
        styles.glow,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          left: width * glow.x,
          top: height * glow.y,
          backgroundColor: color,
        },
        animatedStyle,
      ]}
    />
  );
}

/** A soft gradient with faint, slowly drifting glows, for the Liquid Glass cards to pick up. */
export function AppBackground() {
  const art = useBackgroundArt();
  return (
    <LinearGradient colors={art.gradient} style={StyleSheet.absoluteFill} pointerEvents="none">
      {art.glows.map((color, index) => (
        <Glow key={color} color={color} index={index} />
      ))}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  glow: {
    position: 'absolute',
    opacity: 0.12,
  },
});
