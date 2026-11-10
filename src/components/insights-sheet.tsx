import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { type ReactNode, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DetailsToggle } from '@/components/details-toggle';
import { GlassCard } from '@/components/glass-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useCourseColor, useTheme } from '@/hooks/use-theme';
import { formatDuration } from '@/lib/format';
import {
  guessAccuracy,
  hoursByCourse,
  howLongThingsTake,
  type InsightRange,
  morningStats,
} from '@/lib/insights';
import { useMornings } from '@/state/morning-context';
import { useTodos } from '@/state/todo-context';

const RANGES: { range: InsightRange; label: string }[] = [
  { range: 'week', label: 'Past 7 days' },
  { range: 'all', label: 'All time' },
];

/** The Insights page: where your time goes, from the timer, logged times, and mornings. */
export function InsightsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const theme = useTheme();
  const courseColorOf = useCourseColor();
  const insets = useSafeAreaInsets();
  const { state } = useTodos();
  const { logs } = useMornings();
  const [range, setRange] = useState<InsightRange>('week');
  const todos = state.status === 'ready' ? state.todos : [];
  const now = new Date();

  const courses = hoursByCourse(todos, range, now);
  const total = courses.reduce((sum, course) => sum + course.minutes, 0);
  const kinds = howLongThingsTake(todos, range, now);
  const accuracy = guessAccuracy(todos, range, now);
  const mornings = morningStats(logs ?? [], range, now);
  const longest = Math.max(1, ...courses.map((course) => course.minutes));

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}>
      <View style={[styles.sheet, { backgroundColor: theme.background }]}>
        <View style={styles.header}>
          <ThemedText type="subtitle" accessibilityRole="header" style={styles.flex}>
            Insights
          </ThemedText>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            hitSlop={8}
            style={({ pressed }) => [styles.done, pressed && styles.pressed]}>
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              Done
            </ThemedText>
          </Pressable>
        </View>
        <View style={styles.switcher} accessibilityRole="tablist">
          {RANGES.map((option) => {
            const selected = option.range === range;
            return (
              <Pressable
                key={option.range}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => undefined);
                  setRange(option.range);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                style={[
                  styles.option,
                  { borderColor: theme.accent },
                  selected && { backgroundColor: theme.accent },
                ]}>
                <ThemedText
                  type="smallBold"
                  style={{ color: selected ? theme.onAccent : theme.accent }}>
                  {option.label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>

        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.five }]}>
          <Section icon="clock" title="Time on homework">
            {courses.length === 0 ? (
              <Empty
                text="Nothing logged yet."
                details="Time from the study timer and the “How long did it take?” chips shows up here."
              />
            ) : (
              <>
                <ThemedText type="small" themeColor="textSecondary">
                  {formatDuration(total)} in all
                </ThemedText>
                {courses.map(({ course, minutes }) => (
                  <View key={course} style={styles.barRow}>
                    <ThemedText type="small" style={styles.barLabel} numberOfLines={1}>
                      {course}
                    </ThemedText>
                    <View style={styles.barTrack}>
                      <View
                        style={[
                          styles.bar,
                          {
                            width: `${Math.max(4, (minutes / longest) * 100)}%`,
                            backgroundColor: courseColorOf(course),
                          },
                        ]}
                      />
                    </View>
                    <ThemedText type="small" themeColor="textSecondary" style={styles.barValue}>
                      {formatDuration(minutes)}
                    </ThemedText>
                  </View>
                ))}
              </>
            )}
          </Section>

          <Section icon="hourglass" title="How long things really take">
            {kinds.length === 0 ? (
              <Empty
                text="No finished work logged yet."
                details="Finish a few things with the timer or the time chips to see how long each kind of work really takes you."
              />
            ) : (
              kinds.map((stat) => (
                <View key={stat.label} style={styles.statRow}>
                  <ThemedText type="small" style={styles.flex}>
                    {stat.label}
                    <ThemedText type="small" themeColor="textSecondary">
                      {' '}
                      · {stat.count} done
                    </ThemedText>
                  </ThemedText>
                  <View style={styles.statValue}>
                    <ThemedText type="smallBold">{formatDuration(stat.averageMinutes)}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      guessed {formatDuration(stat.averageGuess)}
                    </ThemedText>
                  </View>
                </View>
              ))
            )}
          </Section>

          <Section icon="sunrise" title="Mornings">
            {mornings.typicalPrep === null ? (
              <Empty
                text="No mornings logged yet."
                details="Answer the “Just woke up?” and “Heading out?” popups on class mornings to see your real prep time and how on time you leave."
              />
            ) : (
              <>
                <ThemedText type="small">
                  You typically take{' '}
                  <ThemedText type="smallBold">
                    {formatDuration(mornings.typicalPrep.minutes)}
                  </ThemedText>{' '}
                  to get ready ({mornings.typicalPrep.mornings}{' '}
                  {mornings.typicalPrep.mornings === 1 ? 'morning' : 'mornings'}).
                </ThemedText>
                {mornings.lateness !== null && (
                  <ThemedText type="small">
                    {describeLateness(mornings.lateness.averageMinutes)} on average · on time{' '}
                    {mornings.lateness.onTime} of {mornings.lateness.mornings}.
                  </ThemedText>
                )}
              </>
            )}
          </Section>

          <Section icon="target" title="Guesses">
            {accuracy === null ? (
              <Empty
                text="No logged times to compare yet."
                details="Once you've logged times for finished work, this shows how your real times compare with the guesses."
              />
            ) : (
              <ThemedText type="small">
                Your work takes about{' '}
                <ThemedText type="smallBold">{Math.round(accuracy.ratio * 100)}%</ThemedText> of the
                guessed time ({accuracy.count} {accuracy.count === 1 ? 'item' : 'items'}).{' '}
                {accuracy.ratio < 0.9
                  ? 'You’re faster than the guesses, and they’re learning that.'
                  : accuracy.ratio > 1.1
                    ? 'Things take you longer than guessed, so plans now give you more time.'
                    : 'The guesses are about right.'}
              </ThemedText>
            )}
          </Section>
        </ScrollView>
      </View>
    </Modal>
  );
}

/** "You leave 4 min late", "You leave 3 min early", or "You leave right on time". */
function describeLateness(minutes: number): string {
  if (minutes > 0) {
    return `You leave ${formatDuration(minutes)} late`;
  }
  return minutes < 0 ? `You leave ${formatDuration(-minutes)} early` : 'You leave right on time';
}

function Section({
  icon,
  title,
  children,
}: {
  icon: 'clock' | 'hourglass' | 'sunrise' | 'target';
  title: string;
  children: ReactNode;
}) {
  const theme = useTheme();
  return (
    <GlassCard style={styles.card}>
      <View style={styles.sectionHeader}>
        <SymbolView name={icon} size={18} tintColor={theme.textSecondary} />
        <ThemedText type="smallBold" accessibilityRole="header">
          {title}
        </ThemedText>
      </View>
      {children}
    </GlassCard>
  );
}

function Empty({ text, details }: { text: string; details: string }) {
  return (
    <View>
      <ThemedText type="small" themeColor="textSecondary">
        {text}
      </ThemedText>
      <DetailsToggle label="How?" details={details} />
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.four,
  },
  flex: {
    flex: 1,
  },
  done: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: Spacing.one,
  },
  switcher: {
    flexDirection: 'row',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
  },
  option: {
    flex: 1,
    minHeight: 40,
    borderWidth: 1.5,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    paddingHorizontal: Spacing.three,
    gap: Spacing.three,
  },
  card: {
    gap: Spacing.two,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  barLabel: {
    width: 84,
  },
  barTrack: {
    flex: 1,
    height: 12,
  },
  bar: {
    height: 12,
    borderRadius: 6,
  },
  barValue: {
    width: 76,
    textAlign: 'right',
  },
  statRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  statValue: {
    alignItems: 'flex-end',
  },
  pressed: {
    opacity: 0.6,
  },
});
