import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatShortDate } from '@/lib/format';
import type { ClassMeeting } from '@/lib/schedule';
import { usePlanner } from '@/state/planner-context';

export type CancelRequest = { meeting: ClassMeeting; date: Date };

/** Only real classes can be cancelled for a day: not exams, and not saved-place routines. */
export function canCancel(meeting: ClassMeeting, examIds: { has: (id: string) => boolean }) {
  return !meeting.id.startsWith('visit-') && !examIds.has(meeting.id);
}

/**
 * Asks "Cancel CS 124 on Mon, Nov 30 only?", then shows "Cancelled" with Undo. Used by the Day
 * timeline (tap a class) and the Classes calendar (long-press a class).
 */
export function ClassCancelBar({
  request,
  onClose,
}: {
  request: CancelRequest | null;
  onClose: () => void;
}) {
  const theme = useTheme();
  const { cancelClass, undoCancel } = usePlanner();
  const [done, setDone] = useState<CancelRequest | null>(null);
  const [error, setError] = useState<string | null>(null);

  const shown = request ?? done;
  if (shown === null) {
    return null;
  }
  const { meeting, date } = shown;
  const when = formatShortDate(date);
  const run = (action: () => Promise<void>, after: () => void) => {
    setError(null);
    action().then(after, () => setError('Couldn’t save that. Try again.'));
  };

  const isAsking = request !== null;
  return (
    <View
      style={[styles.bar, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}
      accessibilityLiveRegion="polite">
      <ThemedText type="small" style={styles.text}>
        {isAsking
          ? `Cancel ${meeting.name} on ${when} only? It still meets every other week.`
          : `${meeting.name} is cancelled on ${when}.`}
      </ThemedText>
      <View style={styles.actions}>
        {isAsking ? (
          <>
            <BarButton
              label="Cancel that day"
              color={theme.danger}
              onPress={() =>
                run(
                  () => cancelClass(meeting.id, date),
                  () => {
                    setDone(request);
                    onClose();
                  },
                )
              }
            />
            <BarButton label="Keep" color={theme.accent} onPress={onClose} />
          </>
        ) : (
          <>
            <BarButton
              label="Undo"
              color={theme.accent}
              onPress={() =>
                run(
                  () => undoCancel(meeting.id, date),
                  () => setDone(null),
                )
              }
            />
            <BarButton label="OK" color={theme.textSecondary} onPress={() => setDone(null)} />
          </>
        )}
      </View>
      {error !== null && (
        <ThemedText type="small" style={{ color: theme.danger }}>
          {error}
        </ThemedText>
      )}
    </View>
  );
}

function BarButton({
  label,
  color,
  onPress,
}: {
  label: string;
  color: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={8} style={styles.button}>
      <ThemedText type="smallBold" style={{ color }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Spacing.three,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  text: {
    flexShrink: 1,
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.four,
  },
  button: {
    minHeight: 44,
    justifyContent: 'center',
  },
});
