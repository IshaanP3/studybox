import { useIsFocused } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Switch, View } from 'react-native';

import { DetailsToggle } from '@/components/details-toggle';
import { GlassCard } from '@/components/glass-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useLiveQuery } from '@/hooks/use-live-query';
import { useTheme } from '@/hooks/use-theme';
import { EVENING_RANGE, SLEEP_GOALS } from '@/lib/day-summaries';
import { formatMinutesOfDay, formatWhen } from '@/lib/format';
import { HEADS_UP_MINUTES } from '@/lib/leave-reminders';
import { nextLeaveReminder, notificationAccess } from '@/lib/notifications';
import type { PlannerSettings } from '@/lib/schedule';
import { useAppMode } from '@/state/app-mode-context';
import { usePlanner } from '@/state/planner-context';

/** How often the "Next" line re-checks while Settings is open. */
const STATUS_REFRESH_MS = 10_000;

/** The switches for leave reminders and the two daily summaries, with the next one scheduled. */
export function ReminderSettings({ saved }: { saved: PlannerSettings }) {
  const theme = useTheme();
  const { updateSettings } = usePlanner();
  const [error, setError] = useState<string | null>(null);
  const isFocused = useIsFocused();
  const isSample = useAppMode().mode === 'sample';
  const anyOn =
    saved.leaveReminders || saved.eveningHeadsUp || saved.morningBriefing || saved.bedtimeReminder;
  const status = useLiveQuery(
    isFocused
      ? `reminders-${JSON.stringify([saved.leaveReminders, saved.eveningHeadsUp, saved.eveningMinutes, saved.morningBriefing, saved.bedtimeReminder, saved.sleepMinutes])}`
      : null,
    async () => ({ access: await notificationAccess(), next: nextLeaveReminder(new Date()) }),
    STATUS_REFRESH_MS,
  );

  const change = (changes: Partial<PlannerSettings>) => {
    setError(null);
    updateSettings({ ...saved, ...changes }).catch(() =>
      setError('Couldn’t change the setting. Try again.'),
    );
  };
  const moveEvening = (steps: number) =>
    change({
      eveningMinutes: Math.min(
        EVENING_RANGE.latest,
        Math.max(EVENING_RANGE.earliest, saved.eveningMinutes + steps * EVENING_RANGE.step),
      ),
    });

  const shown = anyOn && status.status === 'ready' ? status.data : null;
  const denied = shown?.access === 'denied';
  let statusText = '';
  if (shown !== null && !denied) {
    statusText =
      shown.next === null
        ? 'Nothing coming up yet. Notifications are planned while the app is open.'
        : `Next: “${shown.next.title}” ${formatWhen(shown.next.at, new Date())}.`;
  }

  return (
    <GlassCard style={styles.card}>
      <View style={styles.row}>
        <View style={styles.flex}>
          <ThemedText type="smallBold" style={styles.heading} accessibilityRole="header">
            Leave reminders
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {HEADS_UP_MINUTES} min before you leave, then “Leave now”, for every trip.
          </ThemedText>
          <DetailsToggle
            details={`A heads-up ${HEADS_UP_MINUTES} min before it’s time to leave, then “Leave now” with your bus or walk, for every trip to class.`}
          />
        </View>
        <Switch
          value={saved.leaveReminders}
          onValueChange={(leaveReminders) => change({ leaveReminders })}
          trackColor={{ true: theme.accent }}
          accessibilityLabel="Leave reminders"
        />
      </View>

      <View style={[styles.divider, { backgroundColor: theme.border }]} />

      <View style={styles.row}>
        <View style={styles.flex}>
          <ThemedText type="smallBold" style={styles.heading} accessibilityRole="header">
            Morning briefing
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Today’s plan at your wake-up time on class mornings.
          </ThemedText>
          <DetailsToggle details="At your wake-up time on class mornings: when to leave, what’s due today, and the weather." />
        </View>
        <Switch
          value={saved.morningBriefing}
          onValueChange={(morningBriefing) => change({ morningBriefing })}
          trackColor={{ true: theme.accent }}
          accessibilityLabel="Morning briefing"
        />
      </View>

      <View style={[styles.divider, { backgroundColor: theme.border }]} />

      <View style={styles.row}>
        <View style={styles.flex}>
          <ThemedText type="smallBold" style={styles.heading} accessibilityRole="header">
            Evening heads-up
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Tomorrow’s first class, wake-up time, and what’s due.
          </ThemedText>
          <DetailsToggle details="Each evening: tomorrow’s first class, when to wake up and leave, what’s due, and the weather. Skipped when tomorrow is empty." />
        </View>
        <Switch
          value={saved.eveningHeadsUp}
          onValueChange={(eveningHeadsUp) => change({ eveningHeadsUp })}
          trackColor={{ true: theme.accent }}
          accessibilityLabel="Evening heads-up"
        />
      </View>
      {saved.eveningHeadsUp && (
        <View style={styles.timeRow}>
          <ThemedText type="small" themeColor="textSecondary">
            Comes at
          </ThemedText>
          <StepButton
            icon="minus"
            label="Earlier"
            disabled={saved.eveningMinutes <= EVENING_RANGE.earliest}
            onPress={() => moveEvening(-1)}
          />
          <ThemedText type="smallBold" style={styles.time} accessibilityLiveRegion="polite">
            {formatMinutesOfDay(saved.eveningMinutes)}
          </ThemedText>
          <StepButton
            icon="plus"
            label="Later"
            disabled={saved.eveningMinutes >= EVENING_RANGE.latest}
            onPress={() => moveEvening(1)}
          />
        </View>
      )}

      <View style={[styles.divider, { backgroundColor: theme.border }]} />

      <View style={styles.row}>
        <View style={styles.flex}>
          <ThemedText type="smallBold" style={styles.heading} accessibilityRole="header">
            Bedtime
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            “Bed by …” the night before a class or exam, for enough sleep.
          </ThemedText>
          <DetailsToggle details="Half an hour before your bedtime: your sleep goal counted back from tomorrow's wake-up time. Nothing before a day off or a day with nothing planned." />
        </View>
        <Switch
          value={saved.bedtimeReminder}
          onValueChange={(bedtimeReminder) => change({ bedtimeReminder })}
          trackColor={{ true: theme.accent }}
          accessibilityLabel="Bedtime reminder"
        />
      </View>
      {saved.bedtimeReminder && (
        <View style={styles.timeRow} accessibilityRole="radiogroup">
          <ThemedText type="small" themeColor="textSecondary">
            Sleep goal
          </ThemedText>
          {SLEEP_GOALS.map((minutes) => {
            const selected = saved.sleepMinutes === minutes;
            return (
              <Pressable
                key={minutes}
                onPress={() => change({ sleepMinutes: minutes })}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={`${minutes / 60} hours of sleep`}
                hitSlop={4}
                style={[
                  styles.goal,
                  { borderColor: theme.accent },
                  selected && { backgroundColor: theme.accent },
                ]}>
                <ThemedText
                  type="smallBold"
                  style={{ color: selected ? theme.onAccent : theme.accent }}>
                  {minutes / 60} h
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      )}

      {isSample && (
        <ThemedText type="small" themeColor="textSecondary">
          Notifications are off while you look at sample data.
        </ThemedText>
      )}
      {statusText !== '' && !isSample && (
        <ThemedText type="small" themeColor="textSecondary" accessibilityLiveRegion="polite">
          {statusText}
        </ThemedText>
      )}
      {denied && (
        <Pressable
          onPress={() => Linking.openSettings().catch(() => undefined)}
          accessibilityRole="link"
          style={({ pressed }) => pressed && styles.pressed}>
          <ThemedText type="small" style={{ color: theme.danger }}>
            Notifications are off for Expo Go. Tap to open iPhone Settings and turn them on.
          </ThemedText>
        </Pressable>
      )}
      {error !== null && (
        <ThemedText type="small" style={{ color: theme.danger }}>
          {error}
        </ThemedText>
      )}
    </GlassCard>
  );
}

/** A round − or + button that moves the evening time by half an hour. */
function StepButton({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: 'minus' | 'plus';
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${label} by 30 minutes`}
      accessibilityState={{ disabled }}
      hitSlop={6}
      style={({ pressed }) => [
        styles.stepButton,
        { borderColor: theme.accent },
        (pressed || disabled) && styles.pressed,
      ]}>
      <SymbolView name={icon} size={14} weight="semibold" tintColor={theme.accent} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.two,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  flex: {
    flex: 1,
    gap: Spacing.one,
  },
  heading: {
    fontSize: 17,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: Spacing.one,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  goal: {
    minWidth: 52,
    minHeight: 36,
    paddingHorizontal: Spacing.two,
    borderWidth: 1.5,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  time: {
    minWidth: 72,
    textAlign: 'center',
  },
  stepButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.5,
  },
});
