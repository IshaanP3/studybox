// Web only, for checking screens in a browser: the iPhone uses app-tabs.tsx (iOS's own tab bar),
// which has no web version. Same five tabs, as a plain JavaScript tab bar with text labels.
import { Tabs } from 'expo-router/js-tabs';

import { useTheme } from '@/hooks/use-theme';

export default function AppTabs() {
  const colors = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarIcon: () => null,
      }}>
      <Tabs.Screen name="(day)" options={{ title: 'Day' }} />
      <Tabs.Screen name="todo" options={{ title: 'To-Do' }} />
      <Tabs.Screen name="map" options={{ title: 'Map' }} />
      <Tabs.Screen name="classes" options={{ title: 'Classes' }} />
      <Tabs.Screen name="dorm" options={{ title: 'Dorm' }} />
    </Tabs>
  );
}
