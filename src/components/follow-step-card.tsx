import { type SFSymbol, SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, View } from 'react-native';

import { GlassCard } from '@/components/glass-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { FollowStage } from '@/lib/follow-trip';

const STAGE_ICONS: Record<FollowStage, SFSymbol> = {
  'to-stop': 'figure.walk',
  'on-bus': 'bus.fill',
  'to-class': 'figure.walk',
  arrived: 'checkmark.circle.fill',
};

type FollowStepCardProps = {
  stage: FollowStage;
  title: string;
  detail: string;
  /** Moves to "on the bus" by hand, in case the app didn't notice you got on. */
  onBoarded: () => void;
  onEnd: () => void;
};

/** The step of the trip you're on, at the top of the Map while following a bus. */
export function FollowStepCard({ stage, title, detail, onBoarded, onEnd }: FollowStepCardProps) {
  const theme = useTheme();
  return (
    <GlassCard style={styles.card}>
      <View style={styles.row} accessibilityLiveRegion="polite">
        <SymbolView name={STAGE_ICONS[stage]} size={24} tintColor={theme.accent} />
        <View style={styles.text}>
          <ThemedText type="smallBold" accessibilityRole="header">
            {title}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {detail}
          </ThemedText>
        </View>
      </View>
      <View style={styles.actions}>
        {stage === 'to-stop' && (
          <Pressable
            onPress={onBoarded}
            accessibilityRole="button"
            accessibilityHint="Shows where to get off"
            hitSlop={8}
            style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              I&apos;m on the bus
            </ThemedText>
          </Pressable>
        )}
        <Pressable
          onPress={onEnd}
          accessibilityRole="button"
          accessibilityHint="Stops following this bus"
          hitSlop={8}
          style={({ pressed }) => [styles.action, styles.end, pressed && styles.pressed]}>
          <ThemedText type="smallBold" style={{ color: theme.accent }}>
            End
          </ThemedText>
        </Pressable>
      </View>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.two,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  text: {
    flex: 1,
    gap: Spacing.half,
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.four,
  },
  action: {
    minHeight: 32,
    justifyContent: 'center',
  },
  end: {
    marginLeft: 'auto',
  },
  pressed: {
    opacity: 0.6,
  },
});
