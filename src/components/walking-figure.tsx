import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

/** One full stride: left foot forward, then right foot forward. */
const STRIDE_MS = 700;
const LEG_SWING_DEGREES = 28;
const ARM_SWING_DEGREES = 22;
const BOB_PIXELS = 1.5;

type LimbProps = { color: string; length: number; thickness: number; swing: number; phase: 1 | -1 };

/**
 * A stick figure that walks in place: legs step and arms swing opposite each other, with a
 * slight bob each step. The parent moves it along the path.
 */
export function WalkingFigure({ color, size }: { color: string; size: number }) {
  // Swings smoothly between -1 (one foot forward) and 1 (the other), back and forth.
  const stride = useSharedValue(-1);

  useEffect(() => {
    stride.value = withRepeat(
      withTiming(1, { duration: STRIDE_MS / 2, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
  }, [stride]);

  const thickness = Math.max(2, size * 0.09);
  const headSize = size * 0.26;
  const torso = size * 0.32;
  const leg = size * 0.36;
  const arm = size * 0.28;

  // The body is lowest mid-stride (legs apart) and highest as the legs pass each other.
  const bobStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: Math.abs(stride.value) * BOB_PIXELS }],
  }));

  return (
    <Animated.View style={[{ width: size, height: size }, styles.figure, bobStyle]}>
      <View
        style={{
          width: headSize,
          height: headSize,
          borderRadius: headSize / 2,
          backgroundColor: color,
        }}
      />
      <View style={{ alignItems: 'center' }}>
        <View
          style={{
            width: thickness,
            height: torso,
            backgroundColor: color,
            borderRadius: thickness,
          }}
        />
        {/* Arms hang from the shoulders, swinging opposite the legs. */}
        <View style={[styles.joint, { top: thickness }]}>
          <Limb
            color={color}
            length={arm}
            thickness={thickness}
            swing={ARM_SWING_DEGREES}
            phase={-1}
            stride={stride}
          />
          <Limb
            color={color}
            length={arm}
            thickness={thickness}
            swing={ARM_SWING_DEGREES}
            phase={1}
            stride={stride}
          />
        </View>
        {/* Legs hang from the hips. */}
        <View style={[styles.joint, { top: torso - thickness / 2 }]}>
          <Limb
            color={color}
            length={leg}
            thickness={thickness * 1.1}
            swing={LEG_SWING_DEGREES}
            phase={1}
            stride={stride}
          />
          <Limb
            color={color}
            length={leg}
            thickness={thickness * 1.1}
            swing={LEG_SWING_DEGREES}
            phase={-1}
            stride={stride}
          />
        </View>
      </View>
    </Animated.View>
  );
}

function Limb({
  color,
  length,
  thickness,
  swing,
  phase,
  stride,
}: LimbProps & { stride: SharedValue<number> }) {
  const swingStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${stride.value * swing * phase}deg` }],
  }));
  return (
    <Animated.View
      style={[
        styles.limb,
        { width: thickness, height: length, borderRadius: thickness, backgroundColor: color },
        swingStyle,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  figure: {
    alignItems: 'center',
  },
  joint: {
    position: 'absolute',
    alignItems: 'center',
  },
  limb: {
    position: 'absolute',
    // Rotate around the shoulder or hip, not the middle of the limb.
    transformOrigin: 'top',
  },
});
