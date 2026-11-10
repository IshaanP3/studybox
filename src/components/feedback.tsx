import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { usePathname } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/action-button';
import { DetailsToggle } from '@/components/details-toggle';
import { Field, TextField } from '@/components/form-field';
import { GlassCard } from '@/components/glass-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing, TabBarHeight } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  FEEDBACK_SCREENS,
  type FeedbackDraft,
  type FeedbackEntry,
  type FeedbackScreen,
  feedbackAsText,
  feedbackProblem,
  screenForPath,
} from '@/lib/feedback';
import { formatClockTime, formatShortDate } from '@/lib/format';
import { useFeedback } from '@/state/feedback-context';

const RATINGS = [1, 2, 3, 4, 5] as const;

/** A small round button over every tab that opens the feedback form for that tab. */
export function FeedbackButton() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const { openForm } = useFeedback();
  return (
    <Pressable
      onPress={() => openForm(screenForPath(pathname))}
      accessibilityRole="button"
      accessibilityLabel="Send feedback"
      accessibilityHint="Tell the app's author what you liked or what was confusing"
      hitSlop={8}
      style={({ pressed }) => [
        styles.floating,
        {
          bottom: insets.bottom + TabBarHeight + Spacing.three,
          backgroundColor: theme.backgroundElement,
          borderColor: theme.border,
        },
        pressed && styles.pressed,
      ]}>
      <SymbolView name="bubble.left.and.text.bubble.right" size={18} tintColor={theme.accent} />
    </Pressable>
  );
}

/** The feedback form, shown over everything while it's open. */
export function FeedbackForm() {
  const { formScreen, closeForm } = useFeedback();
  return (
    <Modal
      visible={formScreen !== null}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={closeForm}>
      {formScreen !== null && <FeedbackFormBody screen={formScreen} onClose={closeForm} />}
    </Modal>
  );
}

function FeedbackFormBody({ screen, onClose }: { screen: FeedbackScreen; onClose: () => void }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { add } = useFeedback();
  const [draft, setDraft] = useState<FeedbackDraft>({
    name: '',
    screen,
    liked: '',
    confusing: '',
    rating: null,
  });
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const change = (fields: Partial<FeedbackDraft>) => {
    // From the latest draft, so quick changes in a row don't overwrite each other.
    setDraft((previous) => ({ ...previous, ...fields }));
    setError(null);
  };

  const send = async () => {
    const problem = feedbackProblem(draft);
    if (problem !== null) {
      setError(problem);
      return;
    }
    setSending(true);
    try {
      await add(draft);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      setSent(true);
    } catch {
      setError('Couldn’t save it. Try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={[styles.sheet, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <ThemedText type="subtitle" accessibilityRole="header" style={styles.flex}>
          {sent ? 'Thanks!' : 'Send feedback'}
        </ThemedText>
        <Pressable onPress={onClose} accessibilityRole="button" hitSlop={8} style={styles.close}>
          <ThemedText type="smallBold" style={{ color: theme.accent }}>
            {sent ? 'Done' : 'Cancel'}
          </ThemedText>
        </Pressable>
      </View>
      {sent ? (
        <View style={styles.thanks}>
          <SymbolView name="checkmark.circle.fill" size={44} tintColor={theme.success} />
          <ThemedText>
            Your feedback is saved on this phone for the app’s author to read.
          </ThemedText>
          <ActionButton label="Done" onPress={onClose} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.form, { paddingBottom: insets.bottom + Spacing.five }]}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets>
          <ThemedText type="small" themeColor="textSecondary">
            It stays on this phone; nothing is sent over the internet.
          </ThemedText>
          <Field label="Your name (optional)">
            <TextField
              value={draft.name}
              onChangeText={(name) => change({ name })}
              placeholder="Alex"
              accessibilityLabel="Your name"
            />
          </Field>
          <Field label="Which screen?">
            <View style={styles.chips}>
              {FEEDBACK_SCREENS.map((option) => (
                <Chip
                  key={option}
                  label={option}
                  selected={draft.screen === option}
                  onPress={() => change({ screen: option })}
                />
              ))}
            </View>
          </Field>
          <Field label="What did you like?">
            <TextField
              value={draft.liked}
              onChangeText={(liked) => change({ liked })}
              multiline
              style={styles.multiline}
              placeholder="The bus countdown was handy…"
              accessibilityLabel="What you liked"
            />
          </Field>
          <Field label="What was confusing?">
            <TextField
              value={draft.confusing}
              onChangeText={(confusing) => change({ confusing })}
              multiline
              style={styles.multiline}
              placeholder="I didn't know what the Plan card meant…"
              accessibilityLabel="What was confusing"
            />
          </Field>
          <Field label="Overall rating">
            <View style={styles.chips}>
              {RATINGS.map((rating) => (
                <Chip
                  key={rating}
                  label={`${rating}★`}
                  selected={draft.rating === rating}
                  onPress={() => change({ rating: draft.rating === rating ? null : rating })}
                />
              ))}
            </View>
          </Field>
          {error !== null && (
            <ThemedText
              type="small"
              style={{ color: theme.danger }}
              accessibilityLiveRegion="polite">
              {error}
            </ThemedText>
          )}
          <ActionButton label="Send feedback" busy={sending} onPress={send} />
        </ScrollView>
      )}
    </View>
  );
}

function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      style={[
        styles.chip,
        { borderColor: theme.accent },
        selected && { backgroundColor: theme.accent },
      ]}>
      <ThemedText type="smallBold" style={{ color: selected ? theme.onAccent : theme.accent }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

/** Settings → Feedback: everything classmates wrote, newest first, with Copy all and Delete. */
export function FeedbackSettings() {
  const theme = useTheme();
  const { entries, remove, openForm } = useFeedback();
  const [copied, setCopied] = useState(false);
  const list = entries ?? [];

  const copyAll = () =>
    Clipboard.setStringAsync(feedbackAsText(list)).then(
      () => setCopied(true),
      () => Alert.alert('Couldn’t copy', 'Try again.'),
    );

  const confirmRemove = (entry: FeedbackEntry) =>
    Alert.alert('Delete this feedback?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          remove(entry.id).catch(() => Alert.alert('Couldn’t delete it', 'Try again.')),
      },
    ]);

  return (
    <GlassCard style={styles.card}>
      <ThemedText type="smallBold" style={styles.heading} accessibilityRole="header">
        Feedback
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {list.length === 0
          ? 'Feedback from the speech-bubble button shows up here.'
          : `${list.length} ${list.length === 1 ? 'entry' : 'entries'}, newest first.`}
      </ThemedText>
      {list.length === 0 && (
        <DetailsToggle details="When a classmate tries the app, they can tap the speech-bubble button on any tab to leave feedback. It stays on this phone; nothing is sent over the internet." />
      )}
      {list.map((entry) => {
        const when = new Date(entry.at);
        return (
          <View key={entry.id} style={[styles.entry, { borderColor: theme.border }]}>
            <View style={styles.entryHeader}>
              <ThemedText type="smallBold" style={styles.flex}>
                {entry.screen}
                {entry.name.trim() ? ` · ${entry.name.trim()}` : ''}
                {entry.rating === null ? '' : ` · ${entry.rating}★`}
              </ThemedText>
              <Pressable
                onPress={() => confirmRemove(entry)}
                accessibilityRole="button"
                accessibilityLabel="Delete this feedback"
                hitSlop={6}
                style={styles.iconButton}>
                <SymbolView name="trash" size={16} tintColor={theme.textSecondary} />
              </Pressable>
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              {formatShortDate(when)} at {formatClockTime(when)}
            </ThemedText>
            {entry.liked.trim() !== '' && (
              <ThemedText type="small">Liked: {entry.liked}</ThemedText>
            )}
            {entry.confusing.trim() !== '' && (
              <ThemedText type="small">Confusing: {entry.confusing}</ThemedText>
            )}
          </View>
        );
      })}
      <View style={styles.buttons}>
        <ActionButton
          label="Send feedback"
          variant="secondary"
          onPress={() => openForm('Settings')}
        />
        {list.length > 0 && (
          <ActionButton
            label={copied ? 'Copied' : 'Copy all'}
            variant="secondary"
            onPress={copyAll}
          />
        )}
      </View>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  floating: {
    position: 'absolute',
    left: Spacing.four,
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
  sheet: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.two,
  },
  flex: {
    flex: 1,
  },
  close: {
    minHeight: 44,
    justifyContent: 'center',
  },
  thanks: {
    padding: Spacing.three,
    gap: Spacing.three,
    alignItems: 'flex-start',
  },
  form: {
    paddingHorizontal: Spacing.three,
    gap: Spacing.three,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    minHeight: 40,
    minWidth: 48,
    paddingHorizontal: Spacing.three,
    borderWidth: 1.5,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  multiline: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  card: {
    gap: Spacing.two,
  },
  heading: {
    fontSize: 17,
  },
  entry: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.two,
    gap: Spacing.half,
  },
  entryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconButton: {
    width: 44,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
});
