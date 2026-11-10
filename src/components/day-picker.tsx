import * as Haptics from 'expo-haptics';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { relativeDayName } from '@/lib/format';
import { addDays, startOfDay, WEEKDAYS } from '@/lib/schedule';

/** Two weeks of days to pick from, starting today. */
const DAYS_SHOWN = 14;

type DayPickerProps = {
  now: Date;
  selected: Date;
  /** Days that have a class or exam, shown with a dot. */
  busyDays: (date: Date) => boolean;
  onSelect: (date: Date) => void;
};

function shortWeekday(date: Date): string {
  return WEEKDAYS.find((weekday) => weekday.day === date.getDay())?.long.slice(0, 3) ?? '';
}

/** A swipeable row of day chips: Today, Tomorrow, then the weekday and date. */
export function DayPicker({ now, selected, busyDays, onSelect }: DayPickerProps) {
  const theme = useTheme();
  const today = startOfDay(now);
  const days = Array.from({ length: DAYS_SHOWN }, (_, offset) => addDays(today, offset));

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      accessibilityRole="tablist">
      {days.map((day) => {
        const isSelected = day.getTime() === startOfDay(selected).getTime();
        const relative = relativeDayName(day, now);
        const label =
          relative === 'Today' || relative === 'Tomorrow' ? relative : shortWeekday(day);
        return (
          <Pressable
            key={day.getTime()}
            onPress={() => {
              Haptics.selectionAsync().catch(() => undefined);
              onSelect(day);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: isSelected }}
            accessibilityLabel={`${relativeDayName(day, now)}, ${day.getDate()}${busyDays(day) ? ', has classes' : ''}`}
            style={({ pressed }) => [
              styles.chip,
              {
                backgroundColor: isSelected ? theme.accent : theme.backgroundElement,
                borderColor: isSelected ? theme.accent : theme.border,
              },
              pressed && styles.pressed,
            ]}>
            <ThemedText
              type="small"
              style={{ color: isSelected ? theme.onAccent : theme.textSecondary }}>
              {label}
            </ThemedText>
            <ThemedText
              type="smallBold"
              style={[styles.date, { color: isSelected ? theme.onAccent : theme.text }]}>
              {day.getDate()}
            </ThemedText>
            <View
              style={[
                styles.dot,
                {
                  backgroundColor: busyDays(day)
                    ? isSelected
                      ? theme.onAccent
                      : theme.textSecondary
                    : 'transparent',
                },
              ]}
            />
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: Spacing.two,
    paddingRight: Spacing.three,
  },
  chip: {
    minWidth: 64,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.two,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    gap: 2,
  },
  date: {
    fontSize: 18,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  pressed: {
    opacity: 0.7,
  },
});
