import DateTimePicker from '@react-native-community/datetimepicker';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { atMinutes, WEEKDAYS } from '@/lib/schedule';

function minutesOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

/** A chip for each weekday; tapping one adds or removes it. Shared by classes and place routines. */
export function DaysPicker({
  days,
  onChange,
}: {
  days: number[];
  onChange: (days: number[]) => void;
}) {
  const theme = useTheme();
  const toggle = (day: number) =>
    onChange(days.includes(day) ? days.filter((existing) => existing !== day) : [...days, day]);
  return (
    <View style={styles.dayRow}>
      {WEEKDAYS.map((weekday) => {
        const selected = days.includes(weekday.day);
        return (
          <Pressable
            key={weekday.day}
            onPress={() => toggle(weekday.day)}
            accessibilityRole="checkbox"
            accessibilityLabel={weekday.long}
            accessibilityState={{ checked: selected }}
            style={[
              styles.dayChip,
              {
                backgroundColor: selected ? theme.accent : theme.backgroundElement,
                borderColor: selected ? theme.accent : theme.border,
              },
            ]}>
            <ThemedText type="smallBold" style={{ color: selected ? theme.onAccent : theme.text }}>
              {weekday.short}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** "Starts [time] Ends [time]" with iOS time pickers, in minutes after midnight. */
export function TimeRangeFields({
  startMinutes,
  endMinutes,
  onChangeStart,
  onChangeEnd,
}: {
  startMinutes: number;
  endMinutes: number;
  onChangeStart: (minutes: number) => void;
  onChangeEnd: (minutes: number) => void;
}) {
  const today = new Date();
  return (
    <View style={styles.timeRow}>
      <ThemedText themeColor="textSecondary">Starts</ThemedText>
      <DateTimePicker
        value={atMinutes(today, startMinutes)}
        mode="time"
        display="compact"
        onValueChange={(_, date) => onChangeStart(minutesOfDay(date))}
        accessibilityLabel="Start time"
      />
      <ThemedText themeColor="textSecondary">Ends</ThemedText>
      <DateTimePicker
        value={atMinutes(today, endMinutes)}
        mode="time"
        display="compact"
        onValueChange={(_, date) => onChangeEnd(minutesOfDay(date))}
        accessibilityLabel="End time"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  dayRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  dayChip: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.two,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
});
