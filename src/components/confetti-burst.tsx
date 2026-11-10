import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

const CONFETTI_COLORS = ['#FF8A2A', '#A26BFF', '#2FA8FF', '#2BC48A', '#FF5A8A', '#FFD23F'];
const PIECE_COUNT = 8;
const BURST_MS = 500;

type Piece = { angle: number; distance: number; size: number; color: string; spin: number };

function makePieces(): Piece[] {
  return Array.from({ length: PIECE_COUNT }, (_, index) => ({
    // Spread evenly around the circle, with a little randomness so no two bursts match.
    angle: (index / PIECE_COUNT) * 2 * Math.PI + Math.random() * 0.4,
    distance: 18 + Math.random() * 12,
    size: 4 + Math.random() * 3,
    color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
    spin: (Math.random() - 0.5) * 540,
  }));
}

function ConfettiPiece({ piece }: { piece: Piece }) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(1, { duration: BURST_MS, easing: Easing.out(Easing.cubic) });
  }, [progress]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: 1 - progress.value,
    transform: [
      { translateX: Math.cos(piece.angle) * piece.distance * progress.value },
      // A little gravity: pieces drift down as they fly out.
      {
        translateY:
          Math.sin(piece.angle) * piece.distance * progress.value + 12 * progress.value ** 2,
      },
      { rotate: `${piece.spin * progress.value}deg` },
    ],
  }));

  return (
    <Animated.View
      style={[
        styles.piece,
        {
          width: piece.size,
          height: piece.size * 0.6,
          backgroundColor: piece.color,
          marginLeft: -piece.size / 2,
          marginTop: -piece.size * 0.3,
        },
        animatedStyle,
      ]}
    />
  );
}

/** A small burst of colorful confetti from the middle of its parent, played once. */
export function ConfettiBurst() {
  // Pieces are random, so make them once per burst rather than on every render.
  const [pieces] = useState(makePieces);
  return (
    <View style={styles.container} pointerEvents="none">
      {pieces.map((piece, index) => (
        <ConfettiPiece key={index} piece={piece} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  piece: {
    position: 'absolute',
    left: '50%',
    top: '50%',
    borderRadius: 1.5,
  },
});
