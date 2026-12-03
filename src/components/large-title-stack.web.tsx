// Web only, for checking screens in a browser: the iPhone uses large-title-stack.tsx, whose
// see-through header relies on iOS moving the content below it. On the web nothing does, so the
// title would sit on top of the screen; a plain header keeps them apart.
import { Stack } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppBackground } from '@/components/app-background';
import { useTheme } from '@/hooks/use-theme';

export function LargeTitleStack({ children }: { children?: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppBackground />
      <Stack
        screenOptions={{
          headerShadowVisible: false,
          headerStyle: { backgroundColor: theme.background },
          headerTitleStyle: { color: theme.text },
          headerTintColor: theme.accent,
          contentStyle: styles.transparent,
        }}>
        {children}
      </Stack>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  transparent: {
    backgroundColor: 'transparent',
  },
});
