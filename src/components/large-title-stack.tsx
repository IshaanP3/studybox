import { Stack } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppBackground } from '@/components/app-background';
import { useTheme } from '@/hooks/use-theme';

/**
 * A tab's own stack, for Apple's large title that shrinks into a compact bar as you scroll.
 * The background sits behind the stack, so the screen's scroll view comes first, which the
 * large title needs to follow the scrolling. `children` are the stack's `Stack.Screen`s.
 */
export function LargeTitleStack({ children }: { children?: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppBackground />
      <Stack
        screenOptions={{
          headerLargeTitleEnabled: true,
          headerTransparent: true,
          headerShadowVisible: false,
          headerLargeTitleShadowVisible: false,
          headerTitleStyle: { color: theme.text },
          headerLargeTitleStyle: { color: theme.text },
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
