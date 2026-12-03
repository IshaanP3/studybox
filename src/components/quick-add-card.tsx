import DateTimePicker from '@react-native-community/datetimepicker';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { Field, TextField } from '@/components/form-field';
import { GlassCard } from '@/components/glass-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { hasDeepgramKey, useVoiceNote } from '@/hooks/use-voice-note';
import { formatClockTime, formatDue, formatWhen } from '@/lib/format';
import { readNoteWithGemini, readPhotoWithGemini } from '@/lib/gemini';
import { buildingSuggestions } from '@/lib/campus-buildings';
import { defaultExamMinutes } from '@/lib/class-import';
import { addEventToPhoneCalendar } from '@/lib/phone-calendar';
import { pickPhoto } from '@/lib/photo-picker';
import {
  parseQuickAddMany,
  type QuickAddDraft,
  type QuickAddErrors,
  type QuickAddKind,
  validateQuickAdd,
} from '@/lib/quick-add';
import { useAppMode } from '@/state/app-mode-context';
import { usePlanner } from '@/state/planner-context';
import type { NewTodo } from '@/state/todo-context';

const ONE_HOUR_MS = 60 * 60 * 1000;
const GEMINI_API_KEY = process.env.EXPO_PUBLIC_GEMINI_API_KEY ?? '';

type QuickAddCardProps = {
  onAddTodos: (todos: NewTodo[]) => Promise<void>;
  /** Called after saving, with a sentence saying where the items went. */
  onSaved: (message: string) => void;
  onCancel: () => void;
};

/** What the note turned into, plus a sentence saying who read it, so a wrong guess is easy to spot. */
type Reading = { drafts: QuickAddDraft[]; readBy: string };

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

/**
 * Saves drafts: assignments go to the to-do list in one go, events to the phone's calendar.
 * Returns a sentence saying where everything went.
 */
async function saveDrafts(
  drafts: QuickAddDraft[],
  onAddTodos: QuickAddCardProps['onAddTodos'],
  isSample: boolean,
): Promise<string> {
  const todos = drafts.filter((draft) => draft.kind !== 'event');
  const events = drafts.filter((draft) => draft.kind === 'event');
  if (todos.length > 0) {
    await onAddTodos(
      todos.map((draft) =>
        draft.kind === 'exam'
          ? {
              title: draft.title.trim(),
              dueAt: draft.date,
              kind: 'exam',
              location: draft.location.trim(),
              endsAt: draft.end,
            }
          : { title: draft.title.trim(), dueAt: draft.date },
      ),
    );
  }
  if (isSample && events.length > 0) {
    // Sample mode never writes to the real calendar of whoever's phone this is.
    return `Sample data: ${todos.length > 0 ? `added ${plural(todos.length, 'to-do')}; ` : ''}events aren't added to this phone's calendar.`;
  }
  let calendarName = '';
  for (const event of events) {
    if (event.date !== null && event.end !== null) {
      ({ calendarTitle: calendarName } = await addEventToPhoneCalendar({
        title: event.title.trim(),
        start: event.date,
        end: event.end,
        location: event.location.trim(),
      }));
    }
  }
  if (drafts.length === 1) {
    const title = drafts[0].title.trim();
    if (drafts[0].kind === 'exam') {
      return drafts[0].location.trim() === ''
        ? `Added "${title}" to To-Do. Add where it is to get a trip that day.`
        : `Added "${title}" to To-Do. Day will plan the trip to ${drafts[0].location.trim()}.`;
    }
    return todos.length === 1
      ? `Added "${title}" to your to-do list.`
      : `Added "${title}" to your ${calendarName} calendar.`;
  }
  const parts = [
    todos.length > 0 && `${plural(todos.length, 'to-do')} to your list`,
    events.length > 0 && `${plural(events.length, 'event')} to your ${calendarName} calendar`,
  ].filter(Boolean);
  return `Added ${parts.join(' and ')}.`;
}

/** The "+" flow: say, type, or photograph things, check what the app understood, then save. */
export function QuickAddCard({ onAddTodos, onSaved, onCancel }: QuickAddCardProps) {
  const { state } = usePlanner();
  const isSample = useAppMode().mode === 'sample';
  const classes = state.status === 'ready' ? state.classes : [];
  const knownBuildings = buildingSuggestions(classes);
  const [text, setText] = useState('');
  const [reading, setReading] = useState<Reading | null>(null);
  // With several items, which one is open for editing (null shows the list).
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const readText = async () => {
    const readOffline = () => parseQuickAddMany(text, new Date(), knownBuildings);
    setError(null);
    if (GEMINI_API_KEY === '') {
      setReading({ drafts: readOffline(), readBy: 'Read on your phone.' });
      return;
    }
    setBusyLabel('Cleaning it up…');
    try {
      const drafts = await readNoteWithGemini(text, new Date(), classes, GEMINI_API_KEY);
      setReading({ drafts, readBy: 'Cleaned up by Gemini. Check it before saving.' });
    } catch (geminiError) {
      setReading({
        drafts: readOffline(),
        readBy: `Gemini couldn't help (${errorMessage(geminiError, 'no answer')}), so this is the app's own best guess.`,
      });
    } finally {
      setBusyLabel(null);
    }
  };

  const readPhoto = async (source: 'camera' | 'library') => {
    setError(null);
    try {
      const photo = await pickPhoto(source);
      if (photo === null) {
        return;
      }
      setBusyLabel('Reading the photo…');
      const drafts = await readPhotoWithGemini(
        photo.base64,
        photo.mimeType,
        new Date(),
        classes,
        GEMINI_API_KEY,
      );
      setReading({ drafts, readBy: 'Read from your photo by Gemini. Check it before saving.' });
    } catch (photoError) {
      setError(errorMessage(photoError, "Couldn't read that photo. Try again."));
    } finally {
      setBusyLabel(null);
    }
  };

  if (reading === null) {
    return (
      <SayItStep
        text={text}
        onChangeText={setText}
        keyterms={classes.flatMap((meeting) => [meeting.name, meeting.building])}
        busyLabel={busyLabel}
        error={error}
        onNext={readText}
        onPhoto={GEMINI_API_KEY === '' ? null : readPhoto}
        onCancel={onCancel}
      />
    );
  }

  const replaceDraft = (index: number, draft: QuickAddDraft) =>
    setReading({
      ...reading,
      drafts: reading.drafts.map((existing, i) => (i === index ? draft : existing)),
    });

  if (reading.drafts.length === 1) {
    return (
      <ReviewStep
        draft={reading.drafts[0]}
        readBy={reading.readBy}
        buildings={knownBuildings}
        onChange={(draft) => replaceDraft(0, draft)}
        onBack={() => setReading(null)}
        confirmLabel={(draft) =>
          draft.kind === 'event'
            ? 'Add to Calendar'
            : draft.kind === 'exam'
              ? 'Save exam'
              : 'Add to To-Do'
        }
        onConfirm={async (draft) => onSaved(await saveDrafts([draft], onAddTodos, isSample))}
      />
    );
  }

  if (editingIndex !== null) {
    return (
      <ReviewStep
        draft={reading.drafts[editingIndex]}
        readBy={`Item ${editingIndex + 1} of ${reading.drafts.length}.`}
        buildings={knownBuildings}
        onChange={(draft) => replaceDraft(editingIndex, draft)}
        onBack={() => setEditingIndex(null)}
        confirmLabel={() => 'Done'}
        onConfirm={async () => setEditingIndex(null)}
      />
    );
  }

  return (
    <ListReviewStep
      drafts={reading.drafts}
      readBy={reading.readBy}
      onEdit={setEditingIndex}
      onBack={() => setReading(null)}
      onConfirm={async (chosen) => onSaved(await saveDrafts(chosen, onAddTodos, isSample))}
    />
  );
}

/** One line describing when a draft happens: "Due Fri, Oct 9 at 11:59 PM" or "Sat at 8:00 PM · ARC". */
function describeDraft(draft: QuickAddDraft, now: Date): string {
  if (draft.date === null) {
    return draft.kind === 'assignment' ? 'No due date' : 'Needs a time';
  }
  if (draft.kind === 'assignment') {
    return formatDue(draft.date, now);
  }
  if (draft.kind === 'exam') {
    const until = draft.end === null ? '' : `–${formatClockTime(draft.end)}`;
    return `Exam · ${formatWhen(draft.date, now)}${until} · ${draft.location || 'Where is it?'}`;
  }
  const until = draft.end === null ? '' : `–${formatClockTime(draft.end)}`;
  return [`${formatWhen(draft.date, now)}${until}`, draft.location].filter(Boolean).join(' · ');
}

function ListReviewStep({
  drafts,
  readBy,
  onEdit,
  onBack,
  onConfirm,
}: {
  drafts: QuickAddDraft[];
  readBy: string;
  onEdit: (index: number) => void;
  onBack: () => void;
  onConfirm: (chosen: QuickAddDraft[]) => Promise<void>;
}) {
  const theme = useTheme();
  const now = new Date();
  const [chosen, setChosen] = useState(() => new Set(drafts.map((_, index) => index)));
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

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

  const save = async () => {
    const selected = drafts.filter((_, index) => chosen.has(index));
    if (selected.some((draft) => Object.keys(validateQuickAdd(draft)).length > 0)) {
      setSaveError('Some checked items need a fix first. Tap the pencil on the ones marked red.');
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      await onConfirm(selected);
    } catch (error) {
      setSaveError(errorMessage(error, "Couldn't save them. Try again."));
      setSaving(false);
    }
  };

  return (
    <GlassCard style={styles.card}>
      <ThemedText type="smallBold" style={styles.heading}>
        Found {drafts.length} things
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {readBy} Uncheck anything you don&apos;t want, or tap the pencil to change one.
      </ThemedText>

      {drafts.map((draft, index) => {
        const needsFix = Object.keys(validateQuickAdd(draft)).length > 0;
        const checked = chosen.has(index);
        return (
          <View key={index} style={styles.listRow}>
            <Pressable
              onPress={() => toggle(index)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked }}
              accessibilityLabel={draft.title}
              hitSlop={8}
              style={styles.iconButton}>
              <SymbolView
                name={checked ? 'checkmark.circle.fill' : 'circle'}
                size={24}
                tintColor={theme.accent}
              />
            </Pressable>
            <SymbolView
              name={draft.kind === 'assignment' ? 'checklist' : 'calendar'}
              size={18}
              tintColor={theme.textSecondary}
            />
            <View style={styles.flex}>
              <ThemedText numberOfLines={2}>{draft.title || 'Untitled'}</ThemedText>
              <ThemedText
                type="small"
                themeColor="textSecondary"
                style={needsFix && { color: theme.danger }}>
                {needsFix ? 'Needs a fix: tap the pencil' : describeDraft(draft, now)}
              </ThemedText>
            </View>
            <Pressable
              onPress={() => onEdit(index)}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${draft.title}`}
              hitSlop={8}
              style={styles.iconButton}>
              <SymbolView name="pencil" size={18} tintColor={theme.accent} />
            </Pressable>
          </View>
        );
      })}

      {saveError !== null && (
        <ThemedText type="small" style={{ color: theme.danger }} accessibilityLiveRegion="polite">
          {saveError}
        </ThemedText>
      )}

      <View style={styles.buttons}>
        <ActionButton
          label={chosen.size === 0 ? 'Nothing selected' : `Add ${chosen.size}`}
          onPress={save}
          busy={saving}
          disabled={chosen.size === 0}
        />
        <ActionButton label="Back" variant="secondary" onPress={onBack} />
      </View>
    </GlassCard>
  );
}

function SayItStep({
  text,
  onChangeText,
  keyterms,
  busyLabel,
  error,
  onNext,
  onPhoto,
  onCancel,
}: {
  text: string;
  onChangeText: (text: string) => void;
  keyterms: string[];
  busyLabel: string | null;
  error: string | null;
  onNext: () => void;
  /** Null when photos can't be read (no Gemini key). */
  onPhoto: ((source: 'camera' | 'library') => void) | null;
  onCancel: () => void;
}) {
  const theme = useTheme();
  // Speaking adds to whatever is already typed, so a correction can be said after a first try.
  const { voiceStatus, start, stop } = useVoiceNote(keyterms, (spoken) =>
    onChangeText(text.trim() === '' ? spoken : `${text.trim()} ${spoken}`),
  );
  const recording = voiceStatus.status === 'recording';
  const working = busyLabel !== null || voiceStatus.status === 'transcribing';

  const choosePhotoSource = (pick: (source: 'camera' | 'library') => void) =>
    Alert.alert('Add from a photo', 'Take a picture of a flyer, syllabus, or whiteboard.', [
      { text: 'Take Photo', onPress: () => pick('camera') },
      { text: 'Choose from Library', onPress: () => pick('library') },
      { text: 'Cancel', style: 'cancel' },
    ]);

  return (
    <GlassCard style={styles.card}>
      <ThemedText type="smallBold" style={styles.heading}>
        What do you need to add?
      </ThemedText>

      <View style={styles.toolRow}>
        {hasDeepgramKey && (
          <ToolButton
            icon={recording ? 'stop.fill' : 'mic.fill'}
            label={
              recording
                ? `Stop  ${Math.floor(voiceStatus.seconds / 60)}:${String(voiceStatus.seconds % 60).padStart(2, '0')}`
                : 'Speak'
            }
            color={recording ? theme.danger : theme.accent}
            disabled={working}
            onPress={recording ? stop : start}
            accessibilityHint={
              recording
                ? 'Stops recording and writes down what you said'
                : 'Starts recording your voice'
            }
          />
        )}
        {onPhoto !== null && (
          <ToolButton
            icon="camera.fill"
            label="Photo"
            color={theme.accent}
            disabled={working || recording}
            onPress={() => choosePhotoSource(onPhoto)}
            accessibilityHint="Reads a to-do or event from a photo"
          />
        )}
      </View>

      <TextField
        value={text}
        onChangeText={onChangeText}
        placeholder={'"MP3 due Friday at 11:59 pm" or "CS 124 lab Thursday 2 to 4 at Siebel"'}
        multiline
        editable={!recording}
        style={styles.sentenceInput}
        accessibilityLabel="What to add"
        accessibilityHint="Type it, or use Speak to say it"
      />

      {voiceStatus.status === 'transcribing' && <WorkingRow label="Writing down what you said…" />}
      {busyLabel !== null && <WorkingRow label={busyLabel} />}
      {(error !== null || voiceStatus.status === 'error') && (
        <ThemedText type="small" style={{ color: theme.danger }} accessibilityLiveRegion="polite">
          {voiceStatus.status === 'error' ? voiceStatus.message : error}
        </ThemedText>
      )}
      {!working && !recording && (
        <ThemedText type="small" themeColor="textSecondary">
          Assignments go to your to-do list; events go to your calendar. You&apos;ll check it before
          it&apos;s saved.
        </ThemedText>
      )}

      <View style={styles.buttons}>
        <ActionButton
          label="Next"
          onPress={onNext}
          disabled={text.trim() === '' || recording || working}
        />
        <ActionButton label="Cancel" variant="secondary" onPress={onCancel} />
      </View>
    </GlassCard>
  );
}

function ToolButton({
  icon,
  label,
  color,
  disabled,
  onPress,
  accessibilityHint,
}: {
  icon: 'mic.fill' | 'stop.fill' | 'camera.fill';
  label: string;
  color: string;
  disabled: boolean;
  onPress: () => void;
  accessibilityHint: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.toolButton,
        { borderColor: color },
        (pressed || disabled) && styles.pressed,
      ]}>
      <SymbolView name={icon} size={18} tintColor={color} />
      <ThemedText type="smallBold" style={{ color }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

function WorkingRow({ label }: { label: string }) {
  return (
    <View style={styles.workingRow}>
      <ActivityIndicator />
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
    </View>
  );
}

function ReviewStep({
  draft,
  readBy,
  buildings,
  onChange,
  onBack,
  confirmLabel,
  onConfirm,
}: {
  draft: QuickAddDraft;
  readBy: string;
  /** Buildings to suggest for an exam with no building: your class buildings first. */
  buildings: string[];
  onChange: (draft: QuickAddDraft) => void;
  onBack: () => void;
  /** The main button\'s label, which can depend on the draft ("Add to To-Do", "Done"). */
  confirmLabel: (draft: QuickAddDraft) => string;
  /** Saves the draft, or hands it back to the list it came from. */
  onConfirm: (draft: QuickAddDraft) => Promise<void>;
}) {
  const theme = useTheme();
  const [errors, setErrors] = useState<QuickAddErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const switchKind = (kind: QuickAddKind) => {
    if (kind === 'event' && draft.date === null) {
      // An event needs a time; start with the next whole hour.
      const start = new Date(Math.ceil(Date.now() / ONE_HOUR_MS) * ONE_HOUR_MS);
      onChange({ ...draft, kind, date: start, end: new Date(start.getTime() + ONE_HOUR_MS) });
    } else if (kind !== 'assignment' && draft.end === null && draft.date !== null) {
      const minutes = kind === 'exam' ? defaultExamMinutes(draft.title) : 60;
      onChange({ ...draft, kind, end: new Date(draft.date.getTime() + minutes * 60 * 1000) });
    } else {
      onChange({ ...draft, kind });
    }
  };

  const save = async () => {
    const found = validateQuickAdd(draft);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      await onConfirm(draft);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Couldn't save it. Try again.");
      setSaving(false);
    }
  };

  return (
    <GlassCard style={styles.card}>
      <ThemedText type="smallBold" style={styles.heading}>
        Check the details
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {readBy}
      </ThemedText>
      <ThemedText type="smallBold" accessibilityLiveRegion="polite">
        {describeDraft(draft, new Date())}
      </ThemedText>

      <View style={styles.kindRow} accessibilityRole="radiogroup">
        <KindChip
          label="To-Do"
          icon="checklist"
          selected={draft.kind === 'assignment'}
          onPress={() => switchKind('assignment')}
        />
        <KindChip
          label="Calendar event"
          icon="calendar"
          selected={draft.kind === 'event'}
          onPress={() => switchKind('event')}
        />
        <KindChip
          label="Exam"
          icon="graduationcap"
          selected={draft.kind === 'exam'}
          onPress={() => switchKind('exam')}
        />
      </View>

      <Field label="Title" error={errors.title}>
        <TextField
          value={draft.title}
          onChangeText={(title) => onChange({ ...draft, title })}
          hasError={errors.title !== undefined}
          accessibilityLabel="Title"
        />
      </Field>

      {draft.kind === 'assignment' ? (
        <Field label="Due">
          <View style={styles.pickerRow}>
            <Switch
              value={draft.date !== null}
              onValueChange={(hasDue) => {
                const tonight = new Date();
                tonight.setHours(23, 59, 0, 0);
                onChange({ ...draft, date: hasDue ? tonight : null });
              }}
              accessibilityLabel="Has a due date"
            />
            {draft.date === null ? (
              <ThemedText themeColor="textSecondary">No due date</ThemedText>
            ) : (
              <DateTimePicker
                value={draft.date}
                mode="datetime"
                display="compact"
                onValueChange={(_, date) => onChange({ ...draft, date })}
                accessibilityLabel="Due date and time"
              />
            )}
          </View>
        </Field>
      ) : (
        <>
          <Field label="When" error={errors.time}>
            <View style={styles.pickerRow}>
              <ThemedText themeColor="textSecondary" style={styles.pickerLabel}>
                Starts
              </ThemedText>
              <DateTimePicker
                value={draft.date ?? new Date()}
                mode="datetime"
                display="compact"
                onValueChange={(_, date) => {
                  // Keep the same length when the start moves.
                  const length =
                    draft.date !== null && draft.end !== null
                      ? draft.end.getTime() - draft.date.getTime()
                      : ONE_HOUR_MS;
                  // Picking a start time counts as saying one (an exam needs it).
                  onChange({
                    ...draft,
                    date,
                    hasTime: true,
                    end: new Date(date.getTime() + length),
                  });
                }}
                accessibilityLabel="Start date and time"
              />
            </View>
            <View style={styles.pickerRow}>
              <ThemedText themeColor="textSecondary" style={styles.pickerLabel}>
                Ends
              </ThemedText>
              <DateTimePicker
                value={draft.end ?? new Date()}
                mode="datetime"
                display="compact"
                onValueChange={(_, end) => onChange({ ...draft, end })}
                accessibilityLabel="End date and time"
              />
            </View>
          </Field>
          <Field
            label={draft.kind === 'exam' ? 'Where is it?' : 'Where (optional)'}
            hint={
              draft.kind === 'exam' && draft.location.trim() === ''
                ? 'Add the building to get a trip on exam day.'
                : undefined
            }>
            <TextField
              value={draft.location}
              onChangeText={(location) => onChange({ ...draft, location })}
              placeholder={draft.kind === 'exam' ? 'Foellinger Auditorium' : 'Siebel Center'}
              autoCapitalize="words"
              accessibilityLabel="Location"
            />
            {draft.kind === 'exam' && draft.location.trim() === '' && (
              <View style={styles.kindRow}>
                {buildings.slice(0, 4).map((building) => (
                  <KindChip
                    key={building}
                    label={building}
                    icon="building.2"
                    selected={false}
                    onPress={() => onChange({ ...draft, location: building })}
                  />
                ))}
              </View>
            )}
          </Field>
        </>
      )}

      {saveError !== null && (
        <ThemedText type="small" style={{ color: theme.danger }} accessibilityLiveRegion="polite">
          {saveError}
        </ThemedText>
      )}

      <View style={styles.buttons}>
        <ActionButton label={confirmLabel(draft)} onPress={save} busy={saving} />
        <ActionButton label="Back" variant="secondary" onPress={onBack} />
      </View>
    </GlassCard>
  );
}

function KindChip({
  label,
  icon,
  selected,
  onPress,
}: {
  label: string;
  icon: 'checklist' | 'calendar' | 'graduationcap' | 'building.2';
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.kindChip,
        {
          backgroundColor: selected ? theme.accent : theme.backgroundElement,
          borderColor: selected ? theme.accent : theme.border,
        },
        pressed && styles.pressed,
      ]}>
      <SymbolView name={icon} size={16} tintColor={selected ? theme.onAccent : theme.text} />
      <ThemedText type="smallBold" style={{ color: selected ? theme.onAccent : theme.text }}>
        {label}
      </ThemedText>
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
  sentenceInput: {
    minHeight: 88,
    paddingTop: Spacing.three,
    textAlignVertical: 'top',
  },
  toolRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  toolButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    minHeight: 48,
    borderRadius: 24,
    borderWidth: 1.5,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 48,
  },
  iconButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: {
    flex: 1,
  },
  workingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  kindRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  kindChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    minHeight: 44,
    borderRadius: 22,
    borderWidth: 1,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 44,
  },
  pickerLabel: {
    width: 52,
  },
  pressed: {
    opacity: 0.6,
  },
});
