import { StyleSheet, View } from 'react-native';

import { StartTimerButton } from '@/components/study-timer';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatClockTime } from '@/lib/format';
import type { TimelineItem } from '@/lib/timeline';

/** "Study now · MATH 241 Final · until 2:00 PM" with Start, at the top of Day's timeline. */
export function StudyNowLine({ item }: { item: TimelineItem }) {
  const theme = useTheme();
  if (item.todo === undefined || item.end === null) {
    return null;
  }
  const minutes = Math.round((item.end.getTime() - item.start.getTime()) / 60_000);
  return (
    <View style={[styles.line, { borderColor: theme.accent }]} accessibilityLiveRegion="polite">
      <ThemedText type="smallBold" style={styles.text}>
        Study now · {item.todo.title} · until {formatClockTime(item.end)}
      </ThemedText>
      <StartTimerButton todo={item.todo} plannedMinutes={minutes} withLabel />
    </View>
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: 1.5,
    borderRadius: Spacing.three,
    padding: Spacing.two,
  },
  text: {
    flex: 1,
  },
});
