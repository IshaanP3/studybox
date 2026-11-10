import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * A small "More" (or "How?") link that shows a longer explanation underneath when tapped, so a
 * card can open with one line and keep the details one tap away.
 */
export function DetailsToggle({ details, label = 'More' }: { details: string; label?: string }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => setOpen((shown) => !shown)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityHint={open ? 'Hides the details' : 'Shows the details'}
        hitSlop={8}
        style={styles.link}>
        <ThemedText type="small" style={{ color: theme.accent }}>
          {open ? 'Less' : label}
        </ThemedText>
        <SymbolView
          name={open ? 'chevron.up' : 'chevron.down'}
          size={11}
          tintColor={theme.accent}
        />
      </Pressable>
      {open && (
        <Animated.View entering={FadeIn.duration(150)}>
          <ThemedText type="small" themeColor="textSecondary">
            {details}
          </ThemedText>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: Spacing.one,
  },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: Spacing.one,
    minHeight: 32,
  },
});
