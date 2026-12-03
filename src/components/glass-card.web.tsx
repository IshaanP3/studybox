// Web only, for checking screens in a browser: the same plain card the iPhone shows when Liquid
// Glass isn't available, without the fade-in, which doesn't finish on the web and leaves cards dim.
import { StyleSheet, View, type ViewProps } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type GlassCardProps = ViewProps & {
  /** Kept so callers match the iPhone version; there's no fade-in on the web. */
  enterDelay?: number;
};

export function GlassCard({ style, enterDelay: _enterDelay, ...rest }: GlassCardProps) {
  const theme = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: theme.backgroundElement }, style]} {...rest} />
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Spacing.four,
    padding: Spacing.three,
    gap: Spacing.two,
  },
});
