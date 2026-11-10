import { type SFSymbol, SymbolView } from 'expo-symbols';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** What a tag says about its thing: a problem, done, or just information. */
export type TagTone = 'danger' | 'success' | 'neutral';

type TagProps = {
  label: string;
  tone: TagTone;
  /** An SF Symbol before the label. */
  icon?: SFSymbol;
  /** A small dot before the label, for live status. */
  dot?: boolean;
};

/**
 * The one pill every status tag uses ("Missing", "Turned in", "live", the weather), so they look
 * like one family and differ only by color and icon.
 */
export function Tag({ label, tone, icon, dot = false }: TagProps) {
  const theme = useTheme();
  const color = { danger: theme.danger, success: theme.success, neutral: theme.textSecondary }[
    tone
  ];
  return (
    // Theme colors are six-digit hex, so two more digits make a faint tint of the same color.
    <View style={[styles.pill, { backgroundColor: `${color}24` }]}>
      {dot && <View style={[styles.dot, { backgroundColor: color }]} />}
      {icon !== undefined && <SymbolView name={icon} size={12} tintColor={color} />}
      <ThemedText style={[styles.label, { color }]} numberOfLines={1}>
        {label}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexShrink: 1,
    gap: Spacing.one,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: Spacing.two,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  label: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: 600,
  },
});
