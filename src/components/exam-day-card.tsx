import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { GlassCard } from '@/components/glass-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { DEFAULT_EXAM_CHECKLIST, type ExamDay, toggleChecklistItem } from '@/lib/exam-day';
import { formatClockTime, formatDuration, formatTimeRange, relativeDayName } from '@/lib/format';
import { loadExamChecklists, saveExamChecklists } from '@/lib/storage';

/**
 * At the top of Day from the evening before a final until it ends: when and where it is, when
 * to leave, how much you've studied with the timer, and a what-to-bring list you tick off.
 */
export function ExamDayCard({
  examDay,
  leaveAt,
  now,
}: {
  examDay: ExamDay;
  /** When the trip below says to leave for this exam, or null when the trip is to another class. */
  leaveAt: Date | null;
  now: Date;
}) {
  const theme = useTheme();
  const { todo, start, end, studiedMinutes, estimateMinutes } = examDay;
  const [ticked, setTicked] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadExamChecklists().then(
      (lists) => !cancelled && setTicked(lists[todo.id] ?? []),
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [todo.id]);

  const toggle = async (item: string) => {
    setError(null);
    try {
      const lists = toggleChecklistItem(await loadExamChecklists(), todo.id, item);
      await saveExamChecklists(lists);
      setTicked(lists[todo.id] ?? []);
    } catch {
      setError('Couldn’t save that tick. Try again.');
    }
  };

  const building = todo.location?.trim() ?? '';
  const leaveLine =
    leaveAt !== null
      ? `Leave by ${formatClockTime(leaveAt)}`
      : building === ''
        ? 'Add the building on To-Do to get a trip there.'
        : 'When to leave is in the plan below.';

  return (
    <GlassCard style={styles.card}>
      <View style={styles.row}>
        <SymbolView name="graduationcap.fill" size={16} tintColor={theme.danger} />
        <ThemedText type="smallBold" style={{ color: theme.danger }}>
          {relativeDayName(start, now)}’s final
        </ThemedText>
      </View>
      <ThemedText type="subtitle" accessibilityRole="header" style={styles.title}>
        {todo.title}
      </ThemedText>
      <ThemedText type="smallBold">
        {[formatTimeRange(start, end), building || 'Where is it?'].join(' · ')}
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {leaveLine}
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {studiedMinutes > 0
          ? `Studied ${formatDuration(studiedMinutes)} of about ${formatDuration(estimateMinutes)}`
          : `No study time timed yet (about ${formatDuration(estimateMinutes)} planned)`}
      </ThemedText>

      <ThemedText type="smallBold" style={styles.listHeading}>
        What to bring
      </ThemedText>
      {DEFAULT_EXAM_CHECKLIST.map((item) => {
        const checked = ticked.includes(item);
        return (
          <Pressable
            key={item}
            onPress={() => toggle(item)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
            accessibilityLabel={`${item} for ${todo.title}`}
            style={styles.item}>
            <SymbolView
              name={checked ? 'checkmark.circle.fill' : 'circle'}
              size={22}
              tintColor={checked ? theme.success : theme.textSecondary}
            />
            <ThemedText
              style={checked && { textDecorationLine: 'line-through', color: theme.textSecondary }}>
              {item}
            </ThemedText>
          </Pressable>
        );
      })}
      {error !== null && (
        <ThemedText type="small" style={{ color: theme.danger }} accessibilityLiveRegion="polite">
          {error}
        </ThemedText>
      )}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.one,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  title: {
    fontSize: 22,
  },
  listHeading: {
    marginTop: Spacing.two,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    minHeight: 44,
  },
});
