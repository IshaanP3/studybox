// Web only, for checking screens in a browser: the iPhone uses mini-route-map.tsx
// (react-native-maps has no web version). A grey block the same size keeps layouts true.
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import type { CommuteRoute } from '@/lib/google-routes';

const MAP_HEIGHT = 170; // the same as mini-route-map.tsx

export function MiniRouteMap({
  endLabel,
}: {
  route: CommuteRoute;
  startLabel: string;
  endLabel: string;
}) {
  return (
    <View style={styles.frame}>
      <ThemedText type="small" themeColor="textSecondary">
        Map to {endLabel} (iPhone only)
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    height: MAP_HEIGHT,
    borderRadius: Spacing.three,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(128, 128, 128, 0.2)',
  },
});
