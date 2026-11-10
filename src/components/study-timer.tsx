import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatDuration } from '@/lib/format';
import { type ActiveTimer, formatElapsed } from '@/lib/study-timer';
import type { TodoItem } from '@/lib/todos';
import { useStudyTimer } from '@/state/timer-context';

/** The bar at the top of every tab while a study timer runs: what, how long, and Stop. */
export function TimerBar() {
  const { active, stop } = useStudyTimer();
  if (active === null) {
    return null;
  }
  return <RunningTimer timer={active} onStop={stop} />;
}

function RunningTimer({ timer, onStop }: { timer: ActiveTimer; onStop: () => void }) {
  const theme = useTheme();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(tick);
  }, []);
  const planned =
    timer.plannedMinutes === null ? '' : ` of ${formatDuration(timer.plannedMinutes)} planned`;
  return (
    <View
      style={[styles.bar, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
      <SymbolView name="timer" size={20} tintColor={theme.textSecondary} />
      <View style={styles.flex}>
        <ThemedText type="smallBold" numberOfLines={1}>
          {timer.title}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          <ThemedText type="small">{formatElapsed(timer, now)}</ThemedText>
          {planned}
        </ThemedText>
      </View>
      <Pressable
        onPress={onStop}
        accessibilityRole="button"
        accessibilityLabel={`Stop the timer for ${timer.title}`}
        hitSlop={8}
        style={({ pressed }) => [
          styles.stop,
          { backgroundColor: theme.accent },
          pressed && styles.pressed,
        ]}>
        <SymbolView name="stop.fill" size={14} tintColor={theme.onAccent} />
        <ThemedText type="smallBold" style={{ color: theme.onAccent }}>
          Stop
        </ThemedText>
      </Pressable>
    </View>
  );
}

/**
 * A ▶ button that starts the study timer for a to-do; `plannedMinutes` is the session length
 * for the "time's up" nudge. Shows "Timing" while that to-do is the one being timed.
 */
export function StartTimerButton({
  todo,
  plannedMinutes,
  withLabel = false,
}: {
  todo: TodoItem;
  plannedMinutes: number | null;
  withLabel?: boolean;
}) {
  const theme = useTheme();
  const { active, start } = useStudyTimer();
  const timing = active?.todoId === todo.id;
  return (
    <Pressable
      onPress={() => start(todo, plannedMinutes)}
      disabled={timing}
      accessibilityRole="button"
      accessibilityLabel={timing ? `Timing ${todo.title}` : `Start the timer for ${todo.title}`}
      hitSlop={8}
      style={({ pressed }) => [
        styles.start,
        withLabel && [styles.startWithLabel, { borderColor: theme.accent }],
        pressed && styles.pressed,
      ]}>
      <SymbolView
        name={timing ? 'timer' : 'play.fill'}
        size={withLabel ? 14 : 18}
        tintColor={timing ? theme.success : theme.accent}
      />
      {withLabel && (
        <ThemedText type="smallBold" style={{ color: timing ? theme.success : theme.accent }}>
          {timing ? 'Timing' : 'Start'}
        </ThemedText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  flex: {
    flex: 1,
  },
  stop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    minHeight: 44,
    paddingHorizontal: Spacing.three,
    borderRadius: 22,
  },
  start: {
    minWidth: 44,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
  },
  startWithLabel: {
    borderWidth: 1.5,
    borderRadius: 24,
    minHeight: 48,
    paddingHorizontal: Spacing.four,
  },
  pressed: {
    opacity: 0.6,
  },
});
