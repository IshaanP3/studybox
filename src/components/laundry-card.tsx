import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { GlassCard } from '@/components/glass-card';
import { Tag } from '@/components/tag';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useClock } from '@/hooks/use-clock';
import { useTheme } from '@/hooks/use-theme';
import { formatClockTime } from '@/lib/format';
import {
  addTime,
  DEFAULT_LAUNDRY,
  isDone,
  type LaundryState,
  type LaundryTimer,
  type Machine,
  MACHINE_NAMES,
  MINUTE_CHOICES,
  minutesLeft,
  progress,
  startTimer,
} from '@/lib/laundry';
import {
  cancelLaundryReminders,
  type NotificationAccess,
  notificationAccess,
  requestNotificationAccess,
  scheduleLaundryReminders,
} from '@/lib/notifications';
import { loadLaundry, saveLaundry } from '@/lib/storage';
import { useAppMode } from '@/state/app-mode-context';

const MACHINES: Machine[] = ['washer', 'dryer'];
/** The countdown updates this often. */
const TICK_MS = 15_000;
const EXTRA_MINUTES = 5;

/** "Laundry" on the Dorm tab: washer and dryer timers that notify you when a load is done. */
export function LaundryCard() {
  const theme = useTheme();
  const now = useClock(TICK_MS);
  const { mode } = useAppMode();
  // Sample mode never sends notifications to whoever's phone it is.
  const notify = mode === 'real';
  const [state, setState] = useState<LaundryState | null>(null);
  const [access, setAccess] = useState<NotificationAccess | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadLaundry().then(
      (loaded) => !cancelled && setState(loaded),
      () => !cancelled && setState(DEFAULT_LAUNDRY),
    );
    if (notify) {
      notificationAccess().then(
        (answer) => !cancelled && setAccess(answer),
        () => undefined,
      );
    }
    return () => {
      cancelled = true;
    };
  }, [notify]);

  if (state === null) {
    return null;
  }

  const store = (next: LaundryState) => {
    setState(next);
    saveLaundry(next).catch(() => Alert.alert('Couldn’t save', 'Your laundry timer wasn’t saved.'));
  };
  const replaceTimer = (machine: Machine, timer: LaundryTimer | null) => {
    store({
      ...state,
      timers: [
        ...state.timers.filter((other) => other.machine !== machine),
        ...(timer === null ? [] : [timer]),
      ],
    });
    if (notify) {
      (timer === null || isDone(timer, new Date())
        ? cancelLaundryReminders(machine)
        : scheduleLaundryReminders(timer)
      ).catch(() => undefined);
    }
  };
  const start = (machine: Machine, minutes: number) => {
    Haptics.selectionAsync().catch(() => undefined);
    replaceTimer(machine, startTimer(machine, minutes, new Date()));
  };

  const idle = MACHINES.filter(
    (machine) => !state.timers.some((timer) => timer.machine === machine),
  );

  return (
    <GlassCard style={styles.card}>
      <View style={styles.row}>
        <SymbolView name="washer" size={18} tintColor={theme.textSecondary} />
        <ThemedText type="smallBold" accessibilityRole="header">
          Laundry
        </ThemedText>
      </View>

      {MACHINES.map((machine) => {
        const timer = state.timers.find((candidate) => candidate.machine === machine);
        if (timer === undefined) {
          return null;
        }
        const name = MACHINE_NAMES[machine];
        const endsAt = new Date(timer.endsAt);
        if (isDone(timer, now)) {
          return (
            <View key={machine} style={styles.row} accessibilityLiveRegion="polite">
              <Tag label="Done" tone="success" />
              <ThemedText type="small" style={styles.flex}>
                {name} done at {formatClockTime(endsAt)}
              </ThemedText>
              <Pressable
                onPress={() => replaceTimer(machine, null)}
                accessibilityRole="button"
                accessibilityLabel={`Clear the ${name.toLowerCase()}`}
                hitSlop={8}>
                <ThemedText type="smallBold" style={{ color: theme.accent }}>
                  Clear
                </ThemedText>
              </Pressable>
            </View>
          );
        }
        return (
          <View key={machine} style={styles.timer}>
            <View style={styles.row}>
              <ThemedText type="smallBold" style={styles.flex}>
                {name} · {minutesLeft(timer, now)} min left
              </ThemedText>
              <Pressable
                onPress={() => replaceTimer(machine, addTime(timer, EXTRA_MINUTES))}
                accessibilityRole="button"
                accessibilityLabel={`Add ${EXTRA_MINUTES} minutes to the ${name.toLowerCase()}`}
                hitSlop={8}>
                <ThemedText type="smallBold" style={{ color: theme.accent }}>
                  +{EXTRA_MINUTES} min
                </ThemedText>
              </Pressable>
              <Pressable
                onPress={() => replaceTimer(machine, null)}
                accessibilityRole="button"
                accessibilityLabel={`Stop the ${name.toLowerCase()}`}
                hitSlop={8}>
                <ThemedText type="smallBold" style={{ color: theme.accent }}>
                  Stop
                </ThemedText>
              </Pressable>
            </View>
            <View style={[styles.track, { backgroundColor: theme.border }]}>
              <View
                style={[
                  styles.fill,
                  { backgroundColor: theme.accent, width: `${progress(timer, now) * 100}%` },
                ]}
              />
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              Done at {formatClockTime(endsAt)}
            </ThemedText>
          </View>
        );
      })}

      {idle.map((machine) => (
        <View key={machine} style={styles.timer}>
          <ActionButton
            label={`${MACHINE_NAMES[machine]} · ${state.minutes[machine]} min`}
            variant="secondary"
            onPress={() => start(machine, state.minutes[machine])}
            accessibilityHint={`Starts a ${state.minutes[machine]}-minute timer`}
          />
          <View style={styles.chips} accessibilityRole="radiogroup">
            {MINUTE_CHOICES[machine].map((minutes) => {
              const selected = state.minutes[machine] === minutes;
              return (
                <Pressable
                  key={minutes}
                  onPress={() =>
                    store({ ...state, minutes: { ...state.minutes, [machine]: minutes } })
                  }
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${MACHINE_NAMES[machine]} ${minutes} minutes`}
                  style={[
                    styles.chip,
                    { borderColor: theme.accent },
                    selected && { backgroundColor: theme.accent },
                  ]}>
                  <ThemedText
                    type="small"
                    style={{ color: selected ? theme.onAccent : theme.accent }}>
                    {minutes} min
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}

      {idle.includes('washer') && (
        <Pressable
          onPress={() => start('washer', 1)}
          accessibilityRole="button"
          accessibilityHint="Starts a 1-minute washer timer to check the reminders"
          hitSlop={8}>
          <ThemedText type="small" themeColor="textSecondary">
            Try a 1-minute test
          </ThemedText>
        </Pressable>
      )}

      {notify && access !== null && access !== 'granted' && (
        <View style={styles.row}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
            Reminders need notifications turned on.
          </ThemedText>
          <Pressable
            onPress={async () => {
              const answer = await requestNotificationAccess();
              setAccess(answer);
              if (answer !== 'granted') {
                await Linking.openSettings();
              }
            }}
            accessibilityRole="button"
            hitSlop={8}>
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              Turn on
            </ThemedText>
          </Pressable>
        </View>
      )}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.three,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  flex: {
    flex: 1,
  },
  timer: {
    gap: Spacing.two,
  },
  track: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  fill: {
    height: 6,
    borderRadius: 3,
  },
  chips: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  chip: {
    minHeight: 32,
    paddingHorizontal: Spacing.three,
    borderWidth: 1.5,
    borderRadius: 16,
    justifyContent: 'center',
  },
});
