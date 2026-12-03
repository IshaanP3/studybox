import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import {
  type AddedBatch,
  studySessionTitle,
  useAddStudySessions,
} from '@/hooks/use-study-sessions';
import { useTheme } from '@/hooks/use-theme';
import { formatShortDate, formatTimeRange, relativeDayName } from '@/lib/format';
import type { PlannedTodo, StudyBlock } from '@/lib/homework-plan';

/** One session on the list, with which to-do it's for. */
type Row = { key: string; planned: PlannedTodo; session: StudyBlock; index: number };

const keyOf = (planned: PlannedTodo, session: StudyBlock) =>
  `${planned.todo.id}|${session.start.toISOString()}`;

/** Every suggested session in the plan, soonest first. Sessions already added aren't offered. */
export function suggestedRows(plan: PlannedTodo[]): Row[] {
  return plan
    .filter((planned) => planned.status === 'suggested')
    .flatMap((planned) =>
      planned.sessions.map((session, index) => ({
        key: keyOf(planned, session),
        planned,
        session,
        index,
      })),
    )
    .sort((a, b) => a.session.start.getTime() - b.session.start.getTime());
}

/**
 * "Add all to Calendar": every suggested session, ticked, by day. Untick any, add the rest in one
 * go, then Undo takes exactly those back out. Sample mode never touches the real calendar.
 */
export function AddAllSheet({
  visible,
  plan,
  now,
  onClose,
}: {
  visible: boolean;
  plan: PlannedTodo[];
  now: Date;
  onClose: () => void;
}) {
  const theme = useTheme();
  const { addMany, undoAdded } = useAddStudySessions();
  const rows = suggestedRows(plan);
  const [unticked, setUnticked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState<AddedBatch | null>(null);
  const [note, setNote] = useState<{ text: string; isError: boolean } | null>(null);

  const ticked = rows.filter((row) => !unticked.has(row.key));
  const toggle = (key: string) =>
    setUnticked((current) => {
      const next = new Set(current);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });

  const close = () => {
    setUnticked(new Set());
    setAdded(null);
    setNote(null);
    onClose();
  };

  const addTicked = async () => {
    setBusy(true);
    setNote(null);
    // Group by to-do, keeping each one's sessions in order, so titles say "part 1 of 3".
    const groups = new Map<string, { todo: PlannedTodo['todo']; sessions: StudyBlock[] }>();
    for (const row of ticked) {
      const group = groups.get(row.planned.todo.id) ?? { todo: row.planned.todo, sessions: [] };
      group.sessions.push(row.session);
      groups.set(row.planned.todo.id, group);
    }
    try {
      const batch = await addMany([...groups.values()]);
      setAdded(batch);
      setNote({
        text: `Added ${batch.count} ${batch.count === 1 ? 'session' : 'sessions'} to ${batch.calendarName}.`,
        isError: false,
      });
    } catch (error) {
      setNote({
        text: error instanceof Error ? error.message : 'Couldn’t add them. Try again.',
        isError: true,
      });
    } finally {
      setBusy(false);
    }
  };

  const undo = async () => {
    if (added === null) {
      return;
    }
    setBusy(true);
    try {
      await undoAdded(added);
      setNote({ text: 'Took them back out of your calendar.', isError: false });
      setAdded(null);
    } catch {
      setNote({ text: 'Couldn’t take them all back out. Check your calendar.', isError: true });
    } finally {
      setBusy(false);
    }
  };

  // Day headings: "Tomorrow · Thu, Dec 3".
  const days: { label: string; rows: Row[] }[] = [];
  for (const row of rows) {
    const label = `${relativeDayName(row.session.start, now)} · ${formatShortDate(row.session.start)}`;
    const last = days[days.length - 1];
    if (last !== undefined && last.label === label) {
      last.rows.push(row);
    } else {
      days.push({ label, rows: [row] });
    }
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={close}>
      <View style={[styles.sheet, { backgroundColor: theme.background }]}>
        <View style={styles.header}>
          <ThemedText type="subtitle" accessibilityRole="header" style={styles.flex}>
            Add all to Calendar
          </ThemedText>
          <Pressable onPress={close} accessibilityRole="button" hitSlop={8} style={styles.done}>
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              {added === null ? 'Cancel' : 'Done'}
            </ThemedText>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.content}>
          {added === null && (
            <ThemedText type="small" themeColor="textSecondary">
              Untick anything you don’t want. Sessions already in your calendar aren’t listed.
            </ThemedText>
          )}
          {rows.length === 0 && (
            <ThemedText themeColor="textSecondary">
              Nothing left to add: everything planned is already in your calendar.
            </ThemedText>
          )}
          {added === null &&
            days.map((day) => (
              <View key={day.label} style={styles.day}>
                <ThemedText type="smallBold" accessibilityRole="header">
                  {day.label}
                </ThemedText>
                {day.rows.map((row) => {
                  const checked = !unticked.has(row.key);
                  const title = studySessionTitle(
                    row.planned.todo,
                    row.index,
                    row.planned.sessions.length,
                  );
                  return (
                    <Pressable
                      key={row.key}
                      onPress={() => toggle(row.key)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked }}
                      accessibilityLabel={`${formatTimeRange(row.session.start, row.session.end)}, ${title}`}
                      style={styles.row}>
                      <SymbolView
                        name={checked ? 'checkmark.circle.fill' : 'circle'}
                        size={24}
                        tintColor={checked ? theme.accent : theme.textSecondary}
                      />
                      <View style={styles.flex}>
                        <ThemedText type="smallBold">
                          {formatTimeRange(row.session.start, row.session.end)}
                        </ThemedText>
                        <ThemedText type="small" themeColor="textSecondary">
                          {title}
                        </ThemedText>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          {note !== null && (
            <ThemedText
              accessibilityLiveRegion="polite"
              style={{ color: note.isError ? theme.danger : theme.success }}>
              {note.text}
            </ThemedText>
          )}
          {added === null ? (
            rows.length > 0 && (
              <ActionButton
                label={`Add ${ticked.length} to Calendar`}
                onPress={addTicked}
                busy={busy}
                disabled={ticked.length === 0}
              />
            )
          ) : (
            <ActionButton label="Undo" variant="secondary" onPress={undo} busy={busy} />
          )}
        </ScrollView>
      </View>
    </Modal>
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
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
  },
  day: {
    gap: Spacing.two,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    minHeight: 44,
  },
});
