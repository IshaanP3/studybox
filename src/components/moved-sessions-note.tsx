import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { DetailsToggle } from '@/components/details-toggle';
import { GlassCard } from '@/components/glass-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatTimeRange, relativeDayName } from '@/lib/format';
import { useSessionMover } from '@/state/session-mover';

/** "MP4 → Tuesday 7:15–9:15 PM", or "MP4 (2:00–4:00 PM) removed: no free time". */
function describeMove(
  title: string,
  from: { start: Date; end: Date },
  to: { start: Date; end: Date } | null,
  now: Date,
): string {
  return to === null
    ? `${title} (${formatTimeRange(from.start, from.end)}) removed: no free time`
    : `${title} → ${relativeDayName(to.start, now)} ${formatTimeRange(to.start, to.end)}`;
}

/** Says which missed study sessions were moved, with Undo, until it's dismissed. */
export function MovedSessionsNote() {
  const theme = useTheme();
  const { moved, undo, dismiss } = useSessionMover();
  const [undoing, setUndoing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (moved.length === 0) {
    return null;
  }
  const now = new Date();
  return (
    <GlassCard style={styles.card}>
      <View style={styles.header}>
        <SymbolView name="calendar.badge.clock" size={18} tintColor={theme.textSecondary} />
        <ThemedText type="smallBold" style={styles.flex} accessibilityRole="header">
          {moved.length === 1 ? 'You missed a study session' : 'You missed some study sessions'}
        </ThemedText>
        <Pressable
          onPress={dismiss}
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
          hitSlop={8}
          style={styles.iconButton}>
          <SymbolView name="xmark" size={14} tintColor={theme.textSecondary} />
        </Pressable>
      </View>
      {moved.map((move) => (
        <ThemedText
          key={`${move.todoId}-${move.from.start.getTime()}`}
          type="small"
          themeColor="textSecondary"
          accessibilityLiveRegion="polite">
          {describeMove(move.title, move.from, move.to, now)}
        </ThemedText>
      ))}
      <DetailsToggle details="These sessions passed without the study timer running, so they moved in your calendar to the next free time before their deadline. A session with no free time left was removed. Undo puts them back where they were." />
      {error !== null && (
        <ThemedText type="small" style={{ color: theme.danger }}>
          {error}
        </ThemedText>
      )}
      <Pressable
        onPress={() => {
          setUndoing(true);
          setError(null);
          undo()
            .catch(() => setError('Couldn’t undo that in your calendar. Try again.'))
            .finally(() => setUndoing(false));
        }}
        disabled={undoing}
        accessibilityRole="button"
        accessibilityHint="Puts the sessions back where they were"
        style={({ pressed }) => [styles.undo, pressed && styles.pressed]}>
        {undoing ? (
          <ActivityIndicator />
        ) : (
          <ThemedText type="smallBold" style={{ color: theme.accent }}>
            Undo
          </ThemedText>
        )}
      </Pressable>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.one,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  flex: {
    flex: 1,
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  undo: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
});
