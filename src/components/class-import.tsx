import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { GlassCard } from '@/components/glass-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  type CalendarItem,
  type EventCategory,
  groupCalendarItems,
  type ImportedEvent,
  isClassAlreadyAdded,
  isTodoAlreadyAdded,
  sortWithRules,
  toClassMeeting,
} from '@/lib/class-import';
import { formatClockTime, formatDays, formatMinutesOfDay, formatShortDate } from '@/lib/format';
import { sortEventsWithGemini } from '@/lib/gemini';
import { pickIcsFile } from '@/lib/ics-file';
import {
  itemsFromPhoneCalendar,
  listPhoneCalendars,
  type PhoneCalendar,
} from '@/lib/phone-calendar';
import type { ClassMeeting } from '@/lib/schedule';
import type { TodoItem } from '@/lib/todos';
import type { NewTodo } from '@/state/todo-context';
import { useAppMode } from '@/state/app-mode-context';

const GEMINI_API_KEY = process.env.EXPO_PUBLIC_GEMINI_API_KEY ?? '';

type Preview = {
  source: string;
  events: ImportedEvent[];
  /** Who sorted the events, shown so a wrong guess is easy to explain. */
  sortedBy: string;
};

type ImportStep =
  | { step: 'choose' }
  | { step: 'working'; label: string }
  | { step: 'pick-calendar'; calendars: PhoneCalendar[] }
  | ({ step: 'preview' } & Preview)
  | { step: 'error'; message: string };

export type ImportResult = { classes: Omit<ClassMeeting, 'id'>[]; todos: NewTodo[] };

type ClassImportProps = {
  savedClasses: ClassMeeting[];
  savedTodos: TodoItem[];
  onImport: (result: ImportResult) => Promise<void>;
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

/** Groups the events, then sorts them with Gemini, or with keyword rules if Gemini can't. */
async function sortCalendar(items: CalendarItem[], source: string): Promise<Preview> {
  const byRules = sortWithRules(groupCalendarItems(items, new Date()));
  if (GEMINI_API_KEY === '' || byRules.length === 0) {
    return { source, events: byRules, sortedBy: 'Sorted on your phone.' };
  }
  try {
    const events = await sortEventsWithGemini(byRules, GEMINI_API_KEY);
    return { source, events, sortedBy: 'Sorted by Gemini.' };
  } catch (error) {
    return {
      source,
      events: byRules,
      sortedBy: `Gemini couldn't sort these (${errorMessage(error)}), so the app used its own rules.`,
    };
  }
}

/** What saving an event means: a class on the schedule, or a to-do (exams are also planned for). */
function toTodo(event: ImportedEvent): NewTodo {
  return event.category === 'exam'
    ? {
        title: event.name,
        dueAt: event.nextStart,
        kind: 'exam',
        location: event.building,
        endsAt: event.nextEnd,
      }
    : { title: event.name, dueAt: event.nextStart, kind: 'task' };
}

/** Adds classes, exams, and assignments from an .ics file or a phone calendar, after a preview. */
export function ClassImport({ savedClasses, savedTodos, onImport }: ClassImportProps) {
  const [state, setState] = useState<ImportStep>({ step: 'choose' });
  // In sample mode the phone's real calendar stays private from whoever is trying the app.
  const isSample = useAppMode().mode === 'sample';

  const run = async (label: string, work: () => Promise<ImportStep | null>) => {
    setState({ step: 'working', label });
    try {
      setState((await work()) ?? { step: 'choose' });
    } catch (error) {
      setState({ step: 'error', message: errorMessage(error) });
    }
  };

  const importFile = () =>
    run('Reading the file…', async () => {
      const picked = await pickIcsFile();
      if (picked === null) {
        return null;
      }
      setState({ step: 'working', label: 'Sorting classes, exams, and assignments…' });
      return { step: 'preview', ...(await sortCalendar(picked.items, picked.fileName)) };
    });

  const chooseCalendar = () =>
    run('Opening your calendars…', async () => ({
      step: 'pick-calendar',
      calendars: await listPhoneCalendars(),
    }));

  const importCalendar = (calendar: PhoneCalendar) =>
    run(`Looking through ${calendar.title}…`, async () => {
      const items = await itemsFromPhoneCalendar(calendar.id);
      setState({ step: 'working', label: 'Sorting classes, exams, and assignments…' });
      return { step: 'preview', ...(await sortCalendar(items, calendar.title)) };
    });

  const reset = () => setState({ step: 'choose' });

  return (
    <GlassCard style={styles.card}>
      <ThemedText type="smallBold" style={styles.heading}>
        Import your schedule
      </ThemedText>

      {state.step === 'choose' && (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            Bring in your classes, exams, and assignments at once from your U of I schedule (.ics
            file) or a calendar on this phone, including Google Calendar.
          </ThemedText>
          <View style={styles.buttons}>
            <ActionButton label="Import .ics file" variant="secondary" onPress={importFile} />
            {!isSample && (
              <ActionButton label="From Calendar" variant="secondary" onPress={chooseCalendar} />
            )}
          </View>
        </>
      )}

      {state.step === 'working' && (
        <View style={styles.row}>
          <ActivityIndicator />
          <ThemedText themeColor="textSecondary">{state.label}</ThemedText>
        </View>
      )}

      {state.step === 'error' && <ErrorMessage message={state.message} onBack={reset} />}

      {state.step === 'pick-calendar' && (
        <CalendarList calendars={state.calendars} onPick={importCalendar} onCancel={reset} />
      )}

      {state.step === 'preview' && (
        <ImportPreview
          preview={state}
          savedClasses={savedClasses}
          savedTodos={savedTodos}
          onCancel={reset}
          onConfirm={async (chosen) => {
            await onImport({
              classes: chosen.filter((event) => event.category === 'class').map(toClassMeeting),
              todos: chosen.filter((event) => event.category !== 'class').map(toTodo),
            });
            reset();
          }}
        />
      )}
    </GlassCard>
  );
}

function ErrorMessage({ message, onBack }: { message: string; onBack: () => void }) {
  const theme = useTheme();
  return (
    <>
      <ThemedText style={{ color: theme.danger }} accessibilityLiveRegion="polite">
        {message}
      </ThemedText>
      <View style={styles.buttons}>
        <ActionButton label="Back" variant="secondary" onPress={onBack} />
      </View>
    </>
  );
}

function CalendarList({
  calendars,
  onPick,
  onCancel,
}: {
  calendars: PhoneCalendar[];
  onPick: (calendar: PhoneCalendar) => void;
  onCancel: () => void;
}) {
  const theme = useTheme();
  return (
    <>
      <ThemedText type="small" themeColor="textSecondary">
        Which calendar has your classes? Google calendars show up here once your Google account is
        added in iPhone Settings → Calendar → Accounts.
      </ThemedText>
      {calendars.length === 0 && (
        <ThemedText themeColor="textSecondary">No calendars found on this phone.</ThemedText>
      )}
      {calendars.map((calendar) => (
        <Pressable
          key={calendar.id}
          onPress={() => onPick(calendar)}
          accessibilityRole="button"
          accessibilityLabel={`${calendar.title}, ${calendar.account}`}
          style={({ pressed }) => [styles.listRow, pressed && styles.pressed]}>
          <View style={[styles.calendarDot, { backgroundColor: calendar.color }]} />
          <View style={styles.flex}>
            <ThemedText>{calendar.title}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {calendar.account}
            </ThemedText>
          </View>
          <SymbolView name="chevron.right" size={14} tintColor={theme.textSecondary} />
        </Pressable>
      ))}
      <View style={styles.buttons}>
        <ActionButton label="Cancel" variant="secondary" onPress={onCancel} />
      </View>
    </>
  );
}

const SECTIONS: { category: EventCategory; title: string; explains: string }[] = [
  { category: 'class', title: 'Classes', explains: 'Added to your weekly schedule.' },
  {
    category: 'exam',
    title: 'Exams and quizzes',
    explains: 'Added to To-Do, and your Day tab plans the trip there.',
  },
  { category: 'assignment', title: 'Assignments', explains: 'Added to To-Do.' },
];

function ImportPreview({
  preview,
  savedClasses,
  savedTodos,
  onCancel,
  onConfirm,
}: {
  preview: Preview;
  savedClasses: ClassMeeting[];
  savedTodos: TodoItem[];
  onCancel: () => void;
  onConfirm: (chosen: ImportedEvent[]) => Promise<void>;
}) {
  const theme = useTheme();
  const { events, source, sortedBy } = preview;

  const alreadyAdded = (event: ImportedEvent) =>
    event.category === 'class'
      ? isClassAlreadyAdded(event, savedClasses)
      : isTodoAlreadyAdded(event, savedTodos);
  // Without a building there's no walk to plan, so it can't be a class in this app.
  const blocked = (event: ImportedEvent) =>
    alreadyAdded(event) || (event.category === 'class' && event.building === '');

  const [chosen, setChosen] = useState(
    () =>
      new Set(
        events.flatMap((event, index) =>
          event.category === 'other' || blocked(event) ? [] : [index],
        ),
      ),
  );
  const [showOthers, setShowOthers] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  if (events.length === 0) {
    return (
      <>
        <ThemedText themeColor="textSecondary">Nothing coming up was found in {source}.</ThemedText>
        <View style={styles.buttons}>
          <ActionButton label="Back" variant="secondary" onPress={onCancel} />
        </View>
      </>
    );
  }

  const toggle = (index: number) =>
    setChosen((current) => {
      const next = new Set(current);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });

  const confirm = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      await onConfirm(events.filter((_, index) => chosen.has(index)));
    } catch (error) {
      setSaveError(errorMessage(error));
      setSaving(false);
    }
  };

  const indexed = events.map((event, index) => ({ event, index }));
  const others = indexed.filter(({ event }) => event.category === 'other');

  return (
    <>
      <ThemedText type="small" themeColor="textSecondary">
        From {source}. {sortedBy} Uncheck anything you don&apos;t want.
      </ThemedText>

      {SECTIONS.map(({ category, title, explains }) => {
        const inSection = indexed.filter(({ event }) => event.category === category);
        if (inSection.length === 0) {
          return null;
        }
        return (
          <View key={category} style={styles.section}>
            <ThemedText type="smallBold" accessibilityRole="header">
              {title} ({inSection.length})
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {explains}
            </ThemedText>
            {inSection.map(({ event, index }) => (
              <EventRow
                key={index}
                event={event}
                checked={chosen.has(index)}
                disabled={blocked(event)}
                alreadyAdded={alreadyAdded(event)}
                onToggle={() => toggle(index)}
              />
            ))}
          </View>
        );
      })}

      {others.length > 0 && (
        <View style={styles.section}>
          <Pressable
            onPress={() => setShowOthers((shown) => !shown)}
            accessibilityRole="button"
            accessibilityState={{ expanded: showOthers }}
            style={({ pressed }) => [styles.listRow, pressed && styles.pressed]}>
            <SymbolView
              name={showOthers ? 'chevron.down' : 'chevron.right'}
              size={14}
              tintColor={theme.accent}
            />
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              {showOthers ? 'Hide' : 'Show'} {others.length} not school-related (not added)
            </ThemedText>
          </Pressable>
          {showOthers &&
            others.map(({ event, index }) => (
              <ThemedText key={index} type="small" themeColor="textSecondary">
                {event.title} · {describeWhen(event)}
              </ThemedText>
            ))}
        </View>
      )}

      {saveError !== null && (
        <ThemedText type="small" style={{ color: theme.danger }}>
          {saveError}
        </ThemedText>
      )}
      <View style={styles.buttons}>
        <ActionButton
          label={chosen.size === 0 ? 'Nothing selected' : `Add ${chosen.size}`}
          onPress={confirm}
          busy={saving}
          disabled={chosen.size === 0}
        />
        <ActionButton label="Cancel" variant="secondary" onPress={onCancel} />
      </View>
    </>
  );
}

/** "M W F · 9:00 AM–9:50 AM" for a class, or "Tue, Oct 20, 7:00 PM" for a one-time event. */
function describeWhen(event: ImportedEvent): string {
  return event.category === 'class'
    ? `${formatDays(event.days)} · ${formatMinutesOfDay(event.startMinutes)}–${formatMinutesOfDay(event.endMinutes)}`
    : `${formatShortDate(event.nextStart)}, ${formatClockTime(event.nextStart)}`;
}

function EventRow({
  event,
  checked,
  disabled,
  alreadyAdded,
  onToggle,
}: {
  event: ImportedEvent;
  checked: boolean;
  disabled: boolean;
  alreadyAdded: boolean;
  onToggle: () => void;
}) {
  const theme = useTheme();
  let note = event.building;
  if (alreadyAdded) {
    note = 'Already added';
  } else if (event.building === '') {
    note =
      event.category === 'class'
        ? 'No location, so it can’t be planned. Add it by hand with its building.'
        : 'No location';
  }
  return (
    <Pressable
      disabled={disabled}
      onPress={onToggle}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      accessibilityLabel={event.name}
      style={({ pressed }) => [styles.listRow, (pressed || disabled) && styles.pressed]}>
      <SymbolView
        name={checked ? 'checkmark.circle.fill' : 'circle'}
        size={24}
        tintColor={disabled ? theme.textSecondary : theme.accent}
      />
      <View style={styles.flex}>
        <ThemedText numberOfLines={2}>{event.name}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {describeWhen(event)}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {note}
        </ThemedText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.three,
  },
  heading: {
    fontSize: 17,
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  section: {
    gap: Spacing.two,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    minHeight: 48,
  },
  calendarDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  flex: {
    flex: 1,
  },
  pressed: {
    opacity: 0.6,
  },
});
