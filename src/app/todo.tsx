import * as Haptics from 'expo-haptics';
import { router, useIsFocused } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useEffectEvent, useState } from 'react';
import { Alert, Linking, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ConfettiBurst } from '@/components/confetti-burst';
import { DetailsToggle } from '@/components/details-toggle';
import { ExamWherePrompt } from '@/components/exam-where-prompt';
import { StartTimerButton } from '@/components/study-timer';
import { Tag } from '@/components/tag';
import { GlassCard } from '@/components/glass-card';
import { GradesSheet } from '@/components/grades-sheet';
import { InsightsSheet } from '@/components/insights-sheet';
import { HomeworkPlanCard } from '@/components/homework-plan-card';
import { QuickAddCard } from '@/components/quick-add-card';
import { Screen } from '@/components/screen';
import { LoadingCard, MessageCard } from '@/components/status-card';
import { ThemedText } from '@/components/themed-text';
import { WeekLoadCard } from '@/components/week-load-card';
import { Spacing, TabBarHeight } from '@/constants/theme';
import { useCourseColor, useTheme } from '@/hooks/use-theme';
import { canvasStatusTag } from '@/lib/canvas-api';
import { estimateFor, STUDY_TIME_CHOICES, TIME_TAKEN_CHOICES } from '@/lib/estimates';
import { formatClockTime, formatDue, formatDuration, formatWhen } from '@/lib/format';
import {
  examToLog,
  groupTodos,
  removeDuplicateTodos,
  type TodoItem,
  visibleTodos,
} from '@/lib/todos';
import { useTodos } from '@/state/todo-context';

export default function TodoScreen() {
  const {
    state,
    reload,
    addTodos,
    setDone,
    setTimeTaken,
    removeTodo,
    removeDuplicates,
    canvasSync,
    syncCanvas,
    justSubmitted,
    doneAskingAbout,
  } = useTodos();
  const isFocused = useIsFocused();
  // Coming back to this tab picks up new Canvas assignments, at most every few minutes.
  const syncOnFocus = useEffectEvent(() => {
    syncCanvas({ onlyIfStale: true }).catch(() => undefined);
  });
  useEffect(() => {
    if (!isFocused) {
      return;
    }
    const timer = setTimeout(syncOnFocus, 0);
    return () => clearTimeout(timer);
  }, [isFocused]);
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [adding, setAdding] = useState(false);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [showInsights, setShowInsights] = useState(false);
  const [showGrades, setShowGrades] = useState(false);
  // The to-do just checked off, while asking how long it took.
  const [askingTimeFor, setAskingTimeFor] = useState<string | null>(null);

  if (state.status === 'loading') {
    return (
      <Screen title="To-Do">
        <LoadingCard label="Loading your to-do list…" />
      </Screen>
    );
  }

  if (state.status === 'error') {
    return (
      <Screen title="To-Do">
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

  const now = new Date();
  const sections = groupTodos(state.todos, now);
  const shown = visibleTodos(state.todos);
  const done = shown.filter((todo) => todo.done);
  const openCount = shown.length - done.length;
  const duplicateCount = shown.length - removeDuplicateTodos(shown).length;

  const confirmRemove = (todo: TodoItem) =>
    Alert.alert(`Delete "${todo.title}"?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          removeTodo(todo.id).catch(() =>
            Alert.alert(`Couldn't delete "${todo.title}"`, 'Try again.'),
          ),
      },
    ]);

  const toggle = (todo: TodoItem) => {
    const finishing = !todo.done;
    setDone(todo.id, finishing).then(
      () => {
        if (finishing) {
          setConfirmation(null);
          setAskingTimeFor(todo.id);
        } else if (askingTimeFor === todo.id) {
          setAskingTimeFor(null);
        }
      },
      () => Alert.alert(`Couldn't update "${todo.title}"`, 'Try again.'),
    );
  };

  // Ask about the item just checked off, then work Canvas just checked off, then a past exam.
  const askingTodo =
    state.todos.find((todo) => todo.id === askingTimeFor && todo.done) ??
    state.todos.find((todo) => justSubmitted.includes(todo.id) && todo.done) ??
    examToLog(state.todos, now);
  const logTime = (todo: TodoItem, minutes: number) => {
    setAskingTimeFor(null);
    doneAskingAbout(todo.id);
    setTimeTaken(todo.id, minutes, { finish: !todo.done }).then(
      () => {
        // What a similar item would be planned at now that this time counts.
        const withTime = state.todos.map((other) =>
          other.id === todo.id ? { ...other, minutesTaken: minutes } : other,
        );
        const next = estimateFor({ ...todo, id: 'similar', minutesTaken: undefined }, withTime);
        setConfirmation(
          todo.kind === 'exam'
            ? `Logged ${formatDuration(minutes)} of studying for ${todo.title}. Exams like it now get about ${formatDuration(next.minutes)}.`
            : `Logged ${formatDuration(minutes)} for ${todo.title}. Work like it is now planned at about ${formatDuration(next.minutes)}.`,
        );
      },
      () => Alert.alert("Couldn't save the time", 'Try again.'),
    );
  };
  const skipLogging = (todo: TodoItem) => {
    setAskingTimeFor(null);
    doneAskingAbout(todo.id);
    if (!todo.done) {
      // An exam that's over: skipping still checks it off, so the question doesn't come back.
      setDone(todo.id, true).catch(() =>
        Alert.alert(`Couldn't update "${todo.title}"`, 'Try again.'),
      );
    }
  };

  return (
    <View style={styles.container}>
      <Screen
        title="To-Do"
        subtitle={openCount === 0 ? 'All caught up' : `${openCount} to do`}
        refreshControl={
          <RefreshControl
            refreshing={canvasSync.status === 'syncing'}
            onRefresh={() => syncCanvas()}
          />
        }>
        <View style={styles.topRow}>
          <View style={styles.flex}>
            <CanvasStatusLine />
          </View>
          <Pressable
            onPress={() => setShowInsights(true)}
            accessibilityRole="button"
            accessibilityHint="Shows where your time goes"
            hitSlop={6}
            style={({ pressed }) => [
              styles.insightsButton,
              { borderColor: theme.accent },
              pressed && styles.pressed,
            ]}>
            <SymbolView name="chart.bar.fill" size={14} tintColor={theme.accent} />
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              Insights
            </ThemedText>
          </Pressable>
          <Pressable
            onPress={() => setShowGrades(true)}
            accessibilityRole="button"
            accessibilityHint="Shows what you need on each final for the grade you want"
            hitSlop={6}
            style={({ pressed }) => [
              styles.insightsButton,
              { borderColor: theme.accent },
              pressed && styles.pressed,
            ]}>
            <SymbolView name="graduationcap.fill" size={14} tintColor={theme.accent} />
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              Grades
            </ThemedText>
          </Pressable>
        </View>
        {askingTodo !== undefined && !adding && (
          <TimeTakenPrompt
            todo={askingTodo}
            fromCanvas={justSubmitted.includes(askingTodo.id) && askingTimeFor !== askingTodo.id}
            onLog={(minutes) => logTime(askingTodo, minutes)}
            onSkip={() => skipLogging(askingTodo)}
          />
        )}
        {confirmation !== null && !adding && (
          <ThemedText themeColor="textSecondary" accessibilityLiveRegion="polite">
            {confirmation}
          </ThemedText>
        )}

        {duplicateCount > 0 && !adding && (
          <MessageCard
            icon="doc.on.doc"
            title={`${duplicateCount} duplicate ${duplicateCount === 1 ? 'to-do' : 'to-dos'} found`}
            message="Some to-dos are on your list twice."
            details="They have the same title and due time. Removing the extra copies keeps the first of each."
            actionLabel="Remove duplicates"
            onAction={() =>
              removeDuplicates().then(
                (removed) =>
                  setConfirmation(
                    `Removed ${removed} duplicate ${removed === 1 ? 'to-do' : 'to-dos'}.`,
                  ),
                () => Alert.alert("Couldn't remove the duplicates", 'Try again.'),
              )
            }
          />
        )}

        {adding && (
          <QuickAddCard
            onAddTodos={addTodos}
            onSaved={(message) => {
              setAdding(false);
              setConfirmation(message);
            }}
            onCancel={() => setAdding(false)}
          />
        )}

        {sections.length === 0 && !adding && done.length > 0 && (
          <MessageCard
            icon="checkmark.circle"
            title="All caught up"
            message="Tap + when something new comes up."
          />
        )}

        {sections.length === 0 && !adding && done.length === 0 && (
          <MessageCard
            icon="tray"
            title="Nothing to do"
            message="Tap + to add an assignment."
            details='You can type it or say it, like "MP3 due Friday at 11:59 PM".'
            actionLabel="Add something"
            onAction={() => setAdding(true)}
          />
        )}

        {sections.map((section) => (
          <GlassCard key={section.title}>
            <View style={styles.sectionHeader}>
              <View
                style={[
                  styles.sectionDot,
                  {
                    backgroundColor:
                      section.title === 'Overdue' ? theme.danger : theme.textSecondary,
                  },
                ]}
              />
              <ThemedText
                type="smallBold"
                accessibilityRole="header"
                style={section.title === 'Overdue' && { color: theme.danger }}>
                {section.title} · {section.items.length}
              </ThemedText>
            </View>
            {section.items.map((todo) => (
              <TodoRow
                key={todo.id}
                todo={todo}
                now={now}
                onToggle={() => toggle(todo)}
                onRemove={() => confirmRemove(todo)}
              />
            ))}
          </GlassCard>
        ))}

        {/* The planning cards come after the list, so what's due next is the first thing seen. */}
        {sections.length > 0 && !adding && <WeekLoadCard todos={state.todos} />}
        {sections.length > 0 && !adding && <HomeworkPlanCard todos={state.todos} />}

        {done.length > 0 && (
          <GlassCard>
            <Pressable
              onPress={() => setShowDone((shown) => !shown)}
              accessibilityRole="button"
              accessibilityState={{ expanded: showDone }}
              style={styles.row}>
              <ThemedText type="smallBold" style={styles.flex}>
                Done ({done.length})
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {showDone ? 'Hide' : 'Show'}
              </ThemedText>
            </Pressable>
            {showDone &&
              done.map((todo) => (
                <TodoRow
                  key={todo.id}
                  todo={todo}
                  now={now}
                  onToggle={() => toggle(todo)}
                  onRemove={() => confirmRemove(todo)}
                />
              ))}
          </GlassCard>
        )}

        {/* Room to scroll the last item above the floating + button. */}
        <View style={styles.bottomSpace} />
      </Screen>

      <InsightsSheet visible={showInsights} onClose={() => setShowInsights(false)} />
      <GradesSheet
        visible={showGrades}
        onClose={() => setShowGrades(false)}
        courseCodes={courseCodesOf(state.todos)}
      />
      {!adding && (
        <AddButton
          bottom={insets.bottom + TabBarHeight + Spacing.three}
          onPress={() => {
            setConfirmation(null);
            setAdding(true);
          }}
        />
      )}
    </View>
  );
}

/** How long the check-off celebration plays before the item moves to Done. */
const CELEBRATION_MS = 450;

function TodoRow({
  todo,
  now,
  onToggle,
  onRemove,
}: {
  todo: TodoItem;
  now: Date;
  onToggle: () => void;
  onRemove: () => void;
}) {
  const theme = useTheme();
  const courseColorOf = useCourseColor();
  const [celebrating, setCelebrating] = useState(false);
  const due = todo.dueAt === null ? null : new Date(todo.dueAt);
  const overdue = !todo.done && due !== null && due < now;
  const tag = canvasStatusTag(todo, now);
  const checked = todo.done || celebrating;

  const press = () => {
    if (todo.done) {
      Haptics.selectionAsync().catch(() => undefined);
      onToggle();
      return;
    }
    // Play the pop, confetti, and buzz first, then let the item slide down into Done.
    setCelebrating(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    setTimeout(onToggle, CELEBRATION_MS);
  };

  return (
    <Animated.View
      style={styles.row}
      entering={FadeIn.duration(150)}
      exiting={FadeOut.duration(200)}
      layout={LinearTransition.duration(220)}>
      <Pressable
        onPress={press}
        disabled={celebrating}
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel={todo.title}
        hitSlop={8}
        style={styles.iconButton}>
        {checked ? (
          <Animated.View entering={ZoomIn.duration(180)}>
            <SymbolView
              name="checkmark.circle.fill"
              size={28}
              tintColor={todo.done ? theme.textSecondary : theme.success}
            />
          </Animated.View>
        ) : (
          <SymbolView name="circle" size={26} tintColor={theme.textSecondary} />
        )}
        {celebrating && <ConfettiBurst />}
      </Pressable>
      <View style={styles.flex}>
        <ThemedText
          style={checked && { textDecorationLine: 'line-through', color: theme.textSecondary }}>
          {todo.title}
        </ThemedText>
        {todo.course ? (
          <ThemedText type="smallBold" style={{ color: courseColorOf(todo.course) }}>
            {todo.course}
          </ThemedText>
        ) : null}
        {due !== null && (
          <ThemedText type="smallBold" style={overdue && { color: theme.danger }}>
            {todo.kind === 'exam'
              ? [`Exam ${formatWhen(due, now)}`, todo.location].filter(Boolean).join(' · ')
              : formatDue(due, now)}
          </ThemedText>
        )}
        {todo.kind === 'exam' && !todo.done && !todo.location?.trim() && (
          <ExamWherePrompt todo={todo} />
        )}
        {tag !== null && (
          <View style={styles.tag}>
            <Tag label={tag.label} tone={tag.tone} />
          </View>
        )}
      </View>
      {!todo.done && <StartTimerButton todo={todo} plannedMinutes={null} />}
      {todo.url ? (
        <Pressable
          onPress={() =>
            Linking.openURL(todo.url ?? '').catch(() =>
              Alert.alert("Couldn't open Canvas", 'Try opening it from the Canvas app.'),
            )
          }
          accessibilityRole="link"
          accessibilityLabel={`Open ${todo.title} in Canvas`}
          hitSlop={8}
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}>
          <SymbolView name="arrow.up.right.square" size={18} tintColor={theme.textSecondary} />
        </Pressable>
      ) : null}
      <Pressable
        onPress={onRemove}
        accessibilityRole="button"
        accessibilityLabel={`Delete ${todo.title}`}
        hitSlop={8}
        style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}>
        <SymbolView name="trash" size={18} tintColor={theme.textSecondary} />
      </Pressable>
    </Animated.View>
  );
}

/** The course codes on To-Do, like "CS 124", once each and in order, for the Grades sheet. */
function courseCodesOf(todos: TodoItem[]): string[] {
  return [
    ...new Set(todos.flatMap((todo) => (todo.course?.trim() ? [todo.course.trim()] : []))),
  ].sort();
}

/** After checking something off: one tap to log how long it took, so estimates learn. */
function TimeTakenPrompt({
  todo,
  fromCanvas,
  onLog,
  onSkip,
}: {
  todo: TodoItem;
  /** Canvas checked it off because you turned it in. */
  fromCanvas: boolean;
  onLog: (minutes: number) => void;
  onSkip: () => void;
}) {
  const theme = useTheme();
  const isExam = todo.kind === 'exam';
  const choices = isExam ? STUDY_TIME_CHOICES : TIME_TAKEN_CHOICES;
  const longest = choices[choices.length - 1];
  return (
    <Animated.View entering={FadeIn.duration(200)} exiting={FadeOut.duration(150)}>
      <GlassCard style={styles.prompt}>
        <ThemedText type="smallBold" accessibilityRole="header">
          {isExam
            ? `How long did you study for ${todo.title}?`
            : `How long did ${todo.title} take?`}
        </ThemedText>
        {fromCanvas && (
          <ThemedText type="small" themeColor="textSecondary">
            Canvas shows you turned it in, so it&apos;s checked off.
          </ThemedText>
        )}
        <View style={styles.chips}>
          {todo.minutesWorked !== undefined && (
            <Pressable
              onPress={() => onLog(todo.minutesWorked ?? 0)}
              accessibilityRole="button"
              accessibilityLabel={`Use the timer's ${formatDuration(todo.minutesWorked)}`}
              style={({ pressed }) => [
                styles.chip,
                { borderColor: theme.accent, backgroundColor: theme.backgroundSelected },
                pressed && styles.pressed,
              ]}>
              <ThemedText type="smallBold" style={{ color: theme.accent }}>
                Timer · {formatDuration(todo.minutesWorked)}
              </ThemedText>
            </Pressable>
          )}
          {choices.map((minutes) => {
            const label =
              minutes === longest ? `${formatDuration(minutes)}+` : formatDuration(minutes);
            return (
              <Pressable
                key={minutes}
                onPress={() => onLog(minutes)}
                accessibilityRole="button"
                accessibilityLabel={`It took ${label}`}
                style={({ pressed }) => [
                  styles.chip,
                  { borderColor: theme.accent },
                  pressed && styles.pressed,
                ]}>
                <ThemedText type="smallBold" style={{ color: theme.accent }}>
                  {label}
                </ThemedText>
              </Pressable>
            );
          })}
          <Pressable
            onPress={onSkip}
            accessibilityRole="button"
            accessibilityLabel="Skip logging the time"
            style={({ pressed }) => [styles.chip, styles.skipChip, pressed && styles.pressed]}>
            <ThemedText type="small" themeColor="textSecondary">
              Skip
            </ThemedText>
          </Pressable>
        </View>
      </GlassCard>
    </Animated.View>
  );
}

/** A short line saying whether Canvas is connected and when it last synced. */
function CanvasStatusLine() {
  const theme = useTheme();
  const { canvasSync, syncCanvas } = useTodos();
  if (canvasSync.status === 'off') {
    return (
      <Pressable
        onPress={() => router.navigate('/settings')}
        accessibilityRole="link"
        style={({ pressed }) => [styles.statusLine, pressed && styles.pressed]}>
        <SymbolView name="link" size={14} tintColor={theme.accent} />
        <ThemedText type="small" style={{ color: theme.accent }}>
          Connect Canvas in Settings
        </ThemedText>
      </Pressable>
    );
  }
  if (canvasSync.status === 'error') {
    return (
      <View>
        <Pressable
          onPress={() => syncCanvas()}
          accessibilityRole="button"
          accessibilityHint="Tries syncing with Canvas again"
          style={({ pressed }) => [styles.statusLine, pressed && styles.pressed]}>
          <SymbolView name="exclamationmark.triangle" size={14} tintColor={theme.danger} />
          <ThemedText type="small" style={[styles.flex, { color: theme.danger }]}>
            Canvas sync failed. Tap to try again.
          </ThemedText>
        </Pressable>
        <DetailsToggle label="Why?" details={canvasSync.message} />
      </View>
    );
  }
  return (
    <View style={styles.statusLine}>
      <SymbolView name="arrow.triangle.2.circlepath" size={14} tintColor={theme.textSecondary} />
      <ThemedText type="small" themeColor="textSecondary">
        {canvasSync.status === 'syncing'
          ? 'Syncing with Canvas…'
          : `Synced with Canvas at ${formatClockTime(canvasSync.at)} · pull to refresh`}
      </ThemedText>
    </View>
  );
}

function AddButton({ bottom, onPress }: { bottom: number; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Add"
      accessibilityHint="Add an assignment or event by typing or speaking"
      onPressIn={() =>
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined)
      }
      style={({ pressed }) => [styles.addButton, { bottom }, pressed && styles.addButtonPressed]}>
      <GlassCard style={[styles.addButtonGlass, { backgroundColor: theme.accent }]}>
        <SymbolView name="plus" size={28} weight="semibold" tintColor={theme.onAccent} />
      </GlassCard>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 44,
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tag: {
    flexDirection: 'row',
    marginTop: Spacing.half,
  },
  prompt: {
    gap: Spacing.two,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    minHeight: 44,
    minWidth: 56,
    paddingHorizontal: Spacing.three,
    borderRadius: 22,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipChip: {
    borderColor: 'transparent',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  insightsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    minHeight: 36,
    paddingHorizontal: Spacing.three,
    borderWidth: 1.5,
    borderRadius: 18,
  },
  statusLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  sectionDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  bottomSpace: {
    height: 96,
  },
  addButton: {
    position: 'absolute',
    right: Spacing.four,
  },
  addButtonGlass: {
    width: 64,
    height: 64,
    borderRadius: 32,
    padding: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addButtonPressed: {
    transform: [{ scale: 0.9 }],
  },
  pressed: {
    opacity: 0.7,
  },
});
