import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { GlassCard } from '@/components/glass-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useLiveQuery } from '@/hooks/use-live-query';
import { useTheme } from '@/hooks/use-theme';
import { notificationAccess, requestNotificationAccess } from '@/lib/notifications';
import { type SetupStep, setupProgress, setupSteps } from '@/lib/setup';
import { useAppMode } from '@/state/app-mode-context';
import { usePlanner } from '@/state/planner-context';

/**
 * "Set up your planner · 2 of 4" at the top of the Day tab, for someone setting up their own
 * copy. Each step ticks itself off once it's really done; the card goes away at 4 of 4 or when
 * hidden, and never shows with sample data.
 */
export function SetupChecklist() {
  const theme = useTheme();
  const { state, updateSettings } = usePlanner();
  const isSample = useAppMode().mode === 'sample';
  // Re-checked after asking, since iOS answers outside the app.
  const [timesAsked, setTimesAsked] = useState(0);
  const access = useLiveQuery(`notify-${timesAsked}`, notificationAccess);

  if (state.status !== 'ready' || isSample || state.settings.setupHidden) {
    return null;
  }
  const { settings } = state;
  const steps = setupSteps({
    settings,
    classCount: state.classes.length,
    notificationsAllowed: access.status === 'ready' && access.data === 'granted',
  });
  const { finished, total, complete } = setupProgress(steps);
  if (complete) {
    return null;
  }

  const turnOnReminders = async () => {
    const answer = await requestNotificationAccess();
    if (answer === 'denied') {
      // iOS only asks once; after that it's a switch in the Settings app.
      await Linking.openSettings();
    }
    setTimesAsked((count) => count + 1);
  };

  const actionFor = (step: SetupStep): { label: string; onPress: () => void } => {
    switch (step.key) {
      case 'home':
        return { label: 'Open Settings', onPress: () => router.navigate('/settings') };
      case 'classes':
        return { label: 'Open Classes', onPress: () => router.navigate('/classes') };
      case 'canvas':
        return { label: 'Open Settings', onPress: () => router.navigate('/settings') };
      case 'reminders':
        return { label: 'Turn on', onPress: () => turnOnReminders().catch(() => undefined) };
    }
  };

  return (
    <GlassCard style={styles.card}>
      <View style={styles.header}>
        <ThemedText type="smallBold" style={styles.flex} accessibilityRole="header">
          Set up your planner · {finished} of {total}
        </ThemedText>
        <Pressable
          onPress={() => updateSettings({ ...settings, setupHidden: true }).catch(() => undefined)}
          accessibilityRole="button"
          accessibilityHint="Hides this checklist"
          hitSlop={8}
          style={styles.hide}>
          <ThemedText type="small" themeColor="textSecondary">
            Hide
          </ThemedText>
        </Pressable>
      </View>
      <View style={[styles.track, { backgroundColor: theme.border }]}>
        <View
          style={[
            styles.fill,
            { width: `${(finished / total) * 100}%`, backgroundColor: theme.success },
          ]}
        />
      </View>
      {steps.map((step) => {
        const finishedStep = step.done || step.skipped;
        const action = actionFor(step);
        return (
          <View key={step.key} style={styles.step}>
            <SymbolView
              name={finishedStep ? 'checkmark.circle.fill' : 'circle'}
              size={22}
              tintColor={finishedStep ? theme.success : theme.textSecondary}
            />
            <View style={styles.flex}>
              <ThemedText
                type="smallBold"
                style={finishedStep && { color: theme.textSecondary }}
                accessibilityLabel={`${step.title}${step.done ? ', done' : step.skipped ? ', skipped' : ''}`}>
                {step.title}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {step.done ? 'Done' : step.skipped ? 'Skipped' : step.detail}
              </ThemedText>
            </View>
            {!finishedStep && (
              <View style={styles.actions}>
                <Pressable
                  onPress={action.onPress}
                  accessibilityRole="button"
                  hitSlop={6}
                  style={({ pressed }) => [
                    styles.action,
                    { borderColor: theme.accent },
                    pressed && styles.pressed,
                  ]}>
                  <ThemedText type="smallBold" style={{ color: theme.accent }}>
                    {action.label}
                  </ThemedText>
                </Pressable>
                {step.key === 'canvas' && (
                  <Pressable
                    onPress={() =>
                      updateSettings({ ...settings, canvasSkipped: true }).catch(() => undefined)
                    }
                    accessibilityRole="button"
                    accessibilityLabel="Skip connecting Canvas"
                    hitSlop={6}>
                    <ThemedText type="small" themeColor="textSecondary">
                      Skip
                    </ThemedText>
                  </Pressable>
                )}
              </View>
            )}
          </View>
        );
      })}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.two,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  flex: {
    flex: 1,
  },
  hide: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: Spacing.one,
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
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 48,
  },
  actions: {
    alignItems: 'center',
    gap: Spacing.half,
  },
  action: {
    minHeight: 36,
    paddingHorizontal: Spacing.three,
    borderWidth: 1.5,
    borderRadius: 18,
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
});
