import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { GlassCard } from '@/components/glass-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useCourseColor, useTheme } from '@/hooks/use-theme';
import { formatDuration, formatShortDuration, relativeDayName } from '@/lib/format';
import { isFinal } from '@/lib/homework-plan';
import { WEEKDAYS } from '@/lib/schedule';
import type { TodoItem } from '@/lib/todos';
import {
  crunchDay,
  type DayLoad,
  HEAVY_MINUTES,
  type LoadLevel,
  weekWorkload,
} from '@/lib/workload';

const CHART_HEIGHT = 96;
const MIN_BAR_HEIGHT = 4;

const LEVEL_NAMES: Record<LoadLevel, string> = {
  free: 'nothing due',
  light: 'light',
  busy: 'busy',
  heavy: 'heavy',
};

/** "Today", "Tue", "Wed". */
function shortDayName(date: Date, now: Date): string {
  const name = relativeDayName(date, now);
  return name === 'Today'
    ? name
    : (WEEKDAYS.find((weekday) => weekday.day === date.getDay())?.long.slice(0, 3) ?? name);
}

/** A bar for each of the next 7 days, sized by the hours of work due, so a crunch shows early. */
export function WeekLoadCard({ todos }: { todos: TodoItem[] }) {
  const theme = useTheme();
  const now = new Date();
  const days = weekWorkload(todos, now);
  const [selected, setSelected] = useState<number | null>(null);
  const crunch = crunchDay(days);
  const total = days.reduce((sum, day) => sum + day.minutes, 0);
  // Bars share one scale; a light week still looks light instead of filling the chart.
  const scale = Math.max(HEAVY_MINUTES * 1.5, ...days.map((day) => day.minutes));
  const levelColor: Record<LoadLevel, string> = {
    free: theme.border,
    light: theme.textSecondary,
    busy: theme.accent,
    heavy: theme.danger,
  };
  const selectedDay = selected === null ? undefined : days[selected];

  return (
    <GlassCard style={styles.card}>
      <ThemedText type="smallBold" accessibilityRole="header">
        This week
      </ThemedText>
      <ThemedText
        type="small"
        style={crunch ? { color: theme.danger } : undefined}
        themeColor={crunch ? undefined : 'textSecondary'}>
        {crunch
          ? `Crunch coming: ${relativeDayName(crunch.date, now)} has ${formatDuration(crunch.minutes)} due.`
          : total === 0
            ? 'Nothing due in the next 7 days.'
            : `A manageable week: ${formatDuration(total)} of work due.`}
      </ThemedText>

      <View style={styles.chart}>
        {days.map((day, index) => {
          const height =
            day.minutes === 0
              ? MIN_BAR_HEIGHT
              : Math.max(MIN_BAR_HEIGHT * 2, (day.minutes / scale) * CHART_HEIGHT);
          const isSelected = selected === index;
          return (
            <Pressable
              key={day.date.toISOString()}
              onPress={() => {
                Haptics.selectionAsync().catch(() => undefined);
                setSelected(isSelected ? null : index);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`${relativeDayName(day.date, now)}: ${
                day.minutes === 0
                  ? 'nothing due'
                  : `${formatDuration(day.minutes)} due, ${LEVEL_NAMES[day.level]}`
              }`}
              accessibilityHint="Shows what's due that day"
              style={[styles.column, isSelected && { backgroundColor: theme.backgroundSelected }]}>
              <ThemedText type="small" themeColor="textSecondary" style={styles.amount}>
                {day.minutes === 0 ? ' ' : formatShortDuration(day.minutes)}
              </ThemedText>
              <View style={styles.barSpace}>
                <View style={[styles.bar, { height, backgroundColor: levelColor[day.level] }]} />
              </View>
              <ThemedText
                type={isSelected ? 'smallBold' : 'small'}
                themeColor={isSelected ? undefined : 'textSecondary'}>
                {shortDayName(day.date, now)}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>

      {selectedDay !== undefined ? (
        <DayDetails day={selectedDay} now={now} color={levelColor[selectedDay.level]} />
      ) : (
        <ThemedText type="small" themeColor="textSecondary">
          Tap a day to see what&apos;s due.
        </ThemedText>
      )}
    </GlassCard>
  );
}

function DayDetails({ day, now, color }: { day: DayLoad; now: Date; color: string }) {
  const courseColorOf = useCourseColor();
  if (day.items.length === 0) {
    return (
      <ThemedText type="small" themeColor="textSecondary">
        Nothing due {relativeDayName(day.date, now).toLowerCase()}.
      </ThemedText>
    );
  }
  return (
    <View style={styles.details}>
      <ThemedText type="smallBold" style={{ color }}>
        {relativeDayName(day.date, now)} · {formatDuration(day.minutes)} due ·{' '}
        {LEVEL_NAMES[day.level]}
      </ThemedText>
      {day.items.map(({ todo, minutes }) => (
        <View key={todo.id} style={styles.detailRow}>
          <ThemedText type="small" style={styles.flex}>
            {todo.kind === 'exam' ? `${todo.title} (exam)` : todo.title}
            {todo.course ? (
              <ThemedText type="small" style={{ color: courseColorOf(todo.course) }}>
                {' '}
                · {todo.course}
              </ThemedText>
            ) : null}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {isFinal(todo) ? 'studied before' : formatDuration(minutes)}
          </ThemedText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.two,
  },
  chart: {
    flexDirection: 'row',
    gap: Spacing.one,
    marginTop: Spacing.one,
  },
  column: {
    flex: 1,
    alignItems: 'center',
    gap: Spacing.one,
    paddingVertical: Spacing.one,
    borderRadius: 12,
    minHeight: 44,
  },
  amount: {
    fontSize: 12,
  },
  barSpace: {
    height: CHART_HEIGHT,
    justifyContent: 'flex-end',
    alignSelf: 'stretch',
    alignItems: 'center',
  },
  bar: {
    width: '60%',
    borderRadius: 6,
  },
  details: {
    gap: Spacing.one,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  flex: {
    flex: 1,
  },
});
