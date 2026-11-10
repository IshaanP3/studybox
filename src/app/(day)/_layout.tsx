import { router, Stack } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet } from 'react-native';

import { LargeTitleStack } from '@/components/large-title-stack';
import { useTheme } from '@/hooks/use-theme';

/** The Day tab's stack: the day itself, with a gear that opens Settings on top of it. */
export default function DayLayout() {
  return (
    <LargeTitleStack>
      <Stack.Screen name="index" options={{ headerRight: () => <SettingsButton /> }} />
      <Stack.Screen name="settings" options={{ title: 'Settings' }} />
    </LargeTitleStack>
  );
}

function SettingsButton() {
  const theme = useTheme();
  return (
    <Pressable
      onPress={() => router.push('/settings')}
      accessibilityRole="button"
      accessibilityLabel="Settings"
      hitSlop={10}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
      <SymbolView name="gearshape" size={22} tintColor={theme.accent} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
});
