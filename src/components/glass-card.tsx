import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Platform, StyleSheet, View, type ViewProps } from 'react-native';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

// Liquid Glass needs iOS 26; some iOS 26 betas lack the API and crash, so check both.
const canUseGlass =
  Platform.OS === 'ios' && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

type GlassCardProps = ViewProps & {
  /** Milliseconds to wait before fading in. */
  enterDelay?: number;
};

/**
 * A rounded card with Liquid Glass on iOS 26 (a plain card elsewhere). It fades in quickly and
 * slides smoothly when the cards around it change; kept subtle on purpose.
 */
export function GlassCard({ style, enterDelay = 0, ...rest }: GlassCardProps) {
  const theme = useTheme();
  return (
    <Animated.View
      entering={FadeIn.delay(enterDelay).duration(200)}
      layout={LinearTransition.duration(220)}>
      {canUseGlass ? (
        <GlassView style={[styles.card, style]} {...rest} />
      ) : (
        <View
          style={[styles.card, { backgroundColor: theme.backgroundElement }, style]}
          {...rest}
        />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Spacing.four,
    padding: Spacing.three,
    gap: Spacing.two,
  },
});
