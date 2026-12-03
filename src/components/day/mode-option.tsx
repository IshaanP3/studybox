import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, View } from 'react-native';

import { GlassCard } from '@/components/glass-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type ModeOptionProps = {
  label: string;
  icon: 'figure.walk' | 'bus';
  detail: string;
  selected: boolean;
  onPress: () => void;
};

export function ModeOption({ label, icon, detail, selected, onPress }: ModeOptionProps) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={() => {
        Haptics.selectionAsync().catch(() => undefined);
        onPress();
      }}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${label}, ${detail}`}
      style={({ pressed }) => [styles.modeOption, pressed && styles.pressed]}>
      <GlassCard
        style={[
          styles.modeCard,
          selected
            ? { borderColor: theme.accent, backgroundColor: theme.accent }
            : { borderColor: 'transparent' },
        ]}>
        <View style={styles.modeLabel}>
          <SymbolView
            name={icon}
            size={20}
            tintColor={selected ? theme.onAccent : theme.textSecondary}
          />
          <ThemedText type="smallBold" style={selected && { color: theme.onAccent }}>
            {label}
          </ThemedText>
        </View>
        <ThemedText
          type="small"
          themeColor="textSecondary"
          style={selected && { color: theme.onAccent }}
          numberOfLines={1}>
          {detail}
        </ThemedText>
      </GlassCard>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  modeOption: {
    flex: 1,
  },
  modeCard: {
    borderWidth: 2,
    gap: Spacing.one,
    paddingVertical: Spacing.two,
  },
  modeLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  pressed: {
    opacity: 0.7,
  },
});
