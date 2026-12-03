import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { ClassCalendar } from '@/components/class-calendar';
import { ClassForm } from '@/components/class-form';
import { ClassImport, type ImportResult } from '@/components/class-import';
import { Screen } from '@/components/screen';
import { LoadingCard, MessageCard } from '@/components/status-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { removeDuplicateClasses } from '@/lib/class-import';
import { formatClockTime, formatDays, formatMinutesOfDay, formatShortDate } from '@/lib/format';
import type { ClassMeeting, DatedEvent } from '@/lib/schedule';
import { examEvents } from '@/lib/todos';
import { usePlanner } from '@/state/planner-context';
import { useTodos } from '@/state/todo-context';

const ONE_MINUTE_MS = 60_000;

/** The current time, refreshed every minute so the calendar's "now" line keeps moving. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), ONE_MINUTE_MS);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

export default function ClassesScreen() {
  const planner = usePlanner();
  const { state: todoState, addTodos } = useTodos();
  const now = useNow();
  // Which form is open: adding a new class, editing a saved one, or none.
  const [form, setForm] = useState<
    { mode: 'add' } | { mode: 'edit'; meeting: ClassMeeting } | null
  >(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const { state, reload } = planner;

  if (state.status === 'loading') {
    return (
      <Screen title="Classes">
        <LoadingCard label="Loading your classes…" />
      </Screen>
    );
  }

  if (state.status === 'error') {
    return (
      <Screen title="Classes">
        <MessageCard
          tone="error"
          icon="exclamationmark.triangle"
          title="Something went wrong"
          message={state.message}
          actionLabel="Try again"
          onAction={reload}
        />
      </Screen>
    );
  }

  const exams = todoState.status === 'ready' ? examEvents(todoState.todos) : [];
  const duplicateCount = state.classes.length - removeDuplicateClasses(state.classes).length;
  const missingLocation = state.classes.filter((meeting) => meeting.building.trim() === '');

  const say = (message: string) => setConfirmation(message);
  const failed = (what: string) => () => Alert.alert(`Couldn't ${what}`, 'Try again.');

  const saveClass = async (meeting: Omit<ClassMeeting, 'id'>) => {
    if (form?.mode === 'edit') {
      await planner.updateClass(form.meeting.id, meeting);
      say(`Saved changes to ${meeting.name}.`);
    } else {
      await planner.addClasses([meeting]);
      say(`Added ${meeting.name}.`);
    }
    setForm(null);
  };

  const importSchedule = async ({ classes, todos }: ImportResult) => {
    await planner.addClasses(classes);
    await addTodos(todos);
    const parts = [
      classes.length > 0 && plural(classes.length, 'class', 'classes'),
      todos.length > 0 && plural(todos.length, 'to-do'),
    ].filter(Boolean);
    say(`Added ${parts.join(' and ')}.`);
  };

  const removeDuplicates = () =>
    planner
      .removeDuplicates()
      .then(
        (removed) => say(`Removed ${plural(removed, 'duplicate class', 'duplicate classes')}.`),
        failed('remove the duplicates'),
      );

  const confirmRemove = (meeting: ClassMeeting) =>
    Alert.alert(`Remove ${meeting.name}?`, 'It will no longer appear in your day plan.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () =>
          planner
            .removeClass(meeting.id)
            .then(() => say(`Removed ${meeting.name}.`), failed(`remove ${meeting.name}`)),
      },
    ]);

  const confirmRemoveAll = () =>
    Alert.alert(
      `Remove all ${state.classes.length} classes?`,
      'Your schedule will be empty until you import it again or add classes by hand. To-dos and exams stay.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove All',
          style: 'destructive',
          onPress: () =>
            planner
              .removeAllClasses()
              .then(
                () => say('Removed all classes. Import your schedule to start fresh.'),
                failed('remove your classes'),
              ),
        },
      ],
    );

  // The calendar shows each meeting of a class; find the saved class to edit or remove it.
  const openClass = (meeting: ClassMeeting) => {
    const saved = state.classes.find((existing) => existing.id === meeting.id) ?? meeting;
    Alert.alert(
      saved.name,
      `${formatDays(saved.days)} · ${formatMinutesOfDay(saved.startMinutes)}–${formatMinutesOfDay(saved.endMinutes)}\n${saved.building || 'No location'}`,
      [
        {
          text: 'Edit',
          onPress: () => {
            setConfirmation(null);
            setForm({ mode: 'edit', meeting: saved });
          },
        },
        { text: 'Remove', style: 'destructive', onPress: () => confirmRemove(saved) },
        { text: 'Close', style: 'cancel' },
      ],
    );
  };

  const openExam = (exam: DatedEvent) =>
    Alert.alert(
      exam.name,
      `Exam on ${formatShortDate(exam.start)} at ${formatClockTime(exam.start)}\n${exam.building}\n\nExams live in your To-Do list; check them off or delete them there.`,
      [
        { text: 'Open To-Do', onPress: () => router.navigate('/todo') },
        { text: 'Close', style: 'cancel' },
      ],
    );

  return (
    <Screen title="Classes" subtitle="Your schedule">
      {confirmation !== null && form === null && (
        <ThemedText themeColor="textSecondary" accessibilityLiveRegion="polite">
          {confirmation}
        </ThemedText>
      )}

      {form !== null && (
        <ClassForm
          key={form.mode === 'edit' ? form.meeting.id : 'new'}
          initial={form.mode === 'edit' ? form.meeting : undefined}
          onSave={saveClass}
          onCancel={() => setForm(null)}
        />
      )}

      {duplicateCount > 0 && form === null && (
        <MessageCard
          icon="doc.on.doc"
          title={`${plural(duplicateCount, 'duplicate class', 'duplicate classes')} found`}
          message="Some classes are in your schedule twice."
          details="They meet on the same days at the same times, usually from importing more than once. Removing the extra copies keeps the first of each."
          actionLabel="Remove duplicates"
          onAction={removeDuplicates}
        />
      )}

      {missingLocation.length > 0 && form === null && (
        <MessageCard
          tone="error"
          icon="mappin.slash"
          title={`${plural(missingLocation.length, 'class', 'classes')} with no location`}
          message={`Tap ${missingLocation.length === 1 ? 'it' : 'one'} on the calendar, then Edit, to add a building.`}
          details={`${missingLocation.map((meeting) => meeting.name).join(', ')}. Without a building, trips there can't be planned.`}
        />
      )}

      {state.classes.length === 0 && exams.length === 0 && form === null ? (
        <MessageCard
          icon="calendar.badge.plus"
          title="No classes yet"
          message="Import your schedule below, or add classes by hand."
          details="Add each class's days, times, and building. The Day tab uses them to plan your mornings."
        />
      ) : (
        <ClassCalendar
          classes={state.classes}
          exams={exams}
          semester={state.semester}
          now={now}
          onPressClass={openClass}
          onPressExam={openExam}
        />
      )}

      {form === null && (
        <>
          <ThemedText type="smallBold" style={styles.heading} accessibilityRole="header">
            Manage classes
          </ThemedText>
          <ClassImport
            savedClasses={state.classes}
            savedTodos={todoState.status === 'ready' ? todoState.todos : []}
            onImport={importSchedule}
          />
          <View style={styles.buttons}>
            <ActionButton
              label="Add a class by hand"
              variant="secondary"
              onPress={() => {
                setConfirmation(null);
                setForm({ mode: 'add' });
              }}
            />
            {state.classes.length > 0 && (
              <ActionButton
                label="Remove all classes"
                variant="danger"
                onPress={confirmRemoveAll}
                accessibilityHint="Asks first, then clears your schedule so you can import it again"
              />
            )}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: {
    fontSize: 17,
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
});
