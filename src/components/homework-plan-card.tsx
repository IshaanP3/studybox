import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { AddAllSheet, suggestedRows } from '@/components/add-all-sheet';
import { DetailsToggle } from '@/components/details-toggle';
import { GlassCard } from '@/components/glass-card';
import { StartTimerButton } from '@/components/study-timer';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useAddStudySessions, usePhoneEvents } from '@/hooks/use-study-sessions';
import { useCourseColor, useTheme } from '@/hooks/use-theme';
import { describeEstimate, MAX_SESSION_MINUTES } from '@/lib/estimates';
import {
  formatCountdown,
  formatDuration,
  formatTimeRange,
  formatWhen,
  relativeDayName,
} from '@/lib/format';
import {
  DAILY_CAP_MINUTES,
  FINALS_PLAN_DAYS,
  isFinal,
  PLAN_DAYS,
  planHomework,
  type PlannedTodo,
  type StudyBlock,
} from '@/lib/homework-plan';
import { tripMeetings } from '@/lib/places';
import type { TodoItem } from '@/lib/todos';
import { usePlanner } from '@/state/planner-context';

const MS_PER_MINUTE = 60_000;

/** How long the next planned session is, for the timer's "time's up" nudge; null if none. */
function nextSessionMinutes(sessions: StudyBlock[], now: Date): number | null {
  const next = sessions.find((session) => session.end > now);
  return next === undefined
    ? null
    : Math.round((next.end.getTime() - next.start.getTime()) / MS_PER_MINUTE);
}

/** "Tuesday 2:00–4:00 PM" */
function describeSession(session: StudyBlock, now: Date): string {
  return `${relativeDayName(session.start, now)} ${formatTimeRange(session.start, session.end)}`;
}

/**
 * The To-Do tab's homework plan: for each thing due this week, how long it should take and
 * when to do it (in sessions of up to 2 hours, in free time between classes and calendar
 * events), with a button to add those sessions to the iPhone calendar.
 */
export function HomeworkPlanCard({ todos }: { todos: TodoItem[] }) {
  const theme = useTheme();
  const planner = usePlanner();
  const calendar = usePhoneEvents();
  const { add: addToCalendar, addingId, message } = useAddStudySessions();
  const [showAddAll, setShowAddAll] = useState(false);
  const now = new Date();

  if (calendar.status === 'loading' || calendar.status === 'idle') {
    return (
      <GlassCard style={styles.card}>
        <PlanHeader />
        <View style={styles.row}>
          <ActivityIndicator />
          <ThemedText type="small" themeColor="textSecondary">
            Checking your calendar for free time…
          </ThemedText>
        </View>
      </GlassCard>
    );
  }

  const plan = planHomework({
    todos,
    classes:
      planner.state.status === 'ready'
        ? tripMeetings(planner.state.classes, planner.state.places)
        : [],
    calendarBusy: calendar.status === 'ready' ? calendar.data : [],
    now,
    semester: planner.state.status === 'ready' ? planner.state.semester : undefined,
  });

  const finals = plan.filter((planned) => isFinal(planned.todo));
  const sessionMinutes = (planned: PlannedTodo) =>
    planned.sessions.reduce(
      (sum, session) => sum + (session.end.getTime() - session.start.getTime()) / MS_PER_MINUTE,
      0,
    );
  const finalsPlanned = finals.reduce((sum, planned) => sum + sessionMinutes(planned), 0);
  const finalsUnplanned = finals.reduce((sum, planned) => sum + planned.unplannedMinutes, 0);
  const suggestedCount = new Set(suggestedRows(plan).map((row) => row.planned.todo.id)).size;

  return (
    <GlassCard style={styles.card}>
      <PlanHeader hasFinals={finals.length > 0} />
      {finals.length > 0 && (
        <ThemedText type="smallBold">
          {[
            `Finals: ${finals.length}`,
            `${formatDuration(finalsPlanned)} planned`,
            finalsUnplanned > 0 ? `${formatDuration(finalsUnplanned)} didn’t fit` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </ThemedText>
      )}
      {suggestedCount >= 2 && (
        <ActionButton
          label="Add all to Calendar"
          onPress={() => setShowAddAll(true)}
          accessibilityHint="Shows every planned session, so you can untick any before adding them"
        />
      )}
      <AddAllSheet
        visible={showAddAll}
        plan={plan}
        now={now}
        onClose={() => setShowAddAll(false)}
      />
      {calendar.status === 'error' && (
        <ThemedText type="small" themeColor="textSecondary">
          {calendar.message} Until then, this plan only works around your classes and exams.
        </ThemedText>
      )}
      {plan.length === 0 && (
        <ThemedText type="small" themeColor="textSecondary">
          Nothing is due in the next {PLAN_DAYS} days, so there&apos;s nothing to plan yet.
        </ThemedText>
      )}
      {plan.map((planned) => (
        <PlanRow
          key={planned.todo.id}
          planned={planned}
          now={now}
          adding={addingId === planned.todo.id}
          disabled={addingId !== null}
          onAdd={() => addToCalendar(planned.todo, planned.sessions)}
        />
      ))}
      {message !== null && (
        <ThemedText
          type="small"
          accessibilityLiveRegion="polite"
          style={{ color: message.isError ? theme.danger : theme.success }}>
          {message.text}
        </ThemedText>
      )}
    </GlassCard>
  );
}

function PlanHeader({ hasFinals = false }: { hasFinals?: boolean }) {
  const theme = useTheme();
  return (
    <View>
      <View style={styles.row}>
        <SymbolView name="calendar.badge.clock" size={18} tintColor={theme.textSecondary} />
        <ThemedText type="smallBold" accessibilityRole="header">
          Plan
        </ThemedText>
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        {hasFinals
          ? `Work due this week and finals in the next ${FINALS_PLAN_DAYS} days, fitted into your free time.`
          : 'Work due this week, fitted into your free time.'}
      </ThemedText>
      <DetailsToggle
        details={`Each item gets its estimated time in sessions of up to ${MAX_SESSION_MINUTES / 60} hours, in free time between 9 AM and 10 PM. Studying for an exam is spread over the days before it.`}
      />
    </View>
  );
}

function PlanRow({
  planned,
  now,
  adding,
  disabled,
  onAdd,
}: {
  planned: PlannedTodo;
  now: Date;
  adding: boolean;
  disabled: boolean;
  onAdd: () => void;
}) {
  const theme = useTheme();
  const courseColorOf = useCourseColor();
  const { todo, estimate, sessions, status, unplannedMinutes, limitedByCap } = planned;
  const worked = todo.minutesWorked ?? 0;
  const due = new Date(todo.dueAt ?? now);
  return (
    <View style={styles.item}>
      <View style={styles.row}>
        <ThemedText style={styles.flex}>{todo.title}</ThemedText>
        {todo.course ? (
          <ThemedText type="smallBold" style={{ color: courseColorOf(todo.course ?? '') }}>
            {todo.course}
          </ThemedText>
        ) : null}
      </View>
      {todo.kind === 'exam' ? (
        <>
          <ThemedText type="smallBold" style={{ color: theme.danger }}>
            Exam {formatCountdown(due, now)}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            About {formatDuration(estimate.minutes)} of studying
            {worked > 0 ? ` (${formatDuration(worked)} done)` : ''} ·{' '}
            {describeEstimate(estimate, todo)}
          </ThemedText>
        </>
      ) : (
        <ThemedText type="small" themeColor="textSecondary">
          About {formatDuration(estimate.minutes)} · {describeEstimate(estimate, todo)}
          {worked > 0 ? ` · ${formatDuration(worked)} done` : ''} · due {formatWhen(due, now)}
        </ThemedText>
      )}
      {sessions.map((session) => (
        <View key={session.start.toISOString()} style={styles.row}>
          <SymbolView
            name={status === 'added' ? 'checkmark.circle.fill' : 'clock'}
            size={14}
            tintColor={status === 'added' ? theme.success : theme.textSecondary}
          />
          <ThemedText type="smallBold">{describeSession(session, now)}</ThemedText>
        </View>
      ))}
      {limitedByCap && unplannedMinutes > 0 ? (
        <ThemedText type="small" style={{ color: theme.danger }}>
          Your days before {todo.kind === 'exam' ? 'it' : 'it’s due'} are full (
          {DAILY_CAP_MINUTES / 60} h a day). {formatDuration(unplannedMinutes)} didn&apos;t fit.
        </ThemedText>
      ) : status === 'no-time' ? (
        <ThemedText type="small" style={{ color: theme.danger }}>
          {todo.kind === 'exam'
            ? 'No free time fits before the exam.'
            : 'No free time fits before it’s due.'}
        </ThemedText>
      ) : unplannedMinutes > 0 ? (
        <ThemedText type="small" style={{ color: theme.danger }}>
          {formatDuration(unplannedMinutes)} more doesn&apos;t fit before{' '}
          {todo.kind === 'exam' ? 'the exam' : 'it’s due'}.
        </ThemedText>
      ) : null}
      {status === 'added' && (
        <ThemedText type="small" style={{ color: theme.success }}>
          In your calendar
        </ThemedText>
      )}
      <View style={styles.buttonRow}>
        {status === 'suggested' && (
          <ActionButton
            label={sessions.length === 1 ? 'Add to Calendar' : `Add ${sessions.length} to Calendar`}
            variant="secondary"
            busy={adding}
            disabled={disabled}
            onPress={onAdd}
            accessibilityHint={`Adds the planned time for ${todo.title} to your iPhone calendar`}
          />
        )}
        <StartTimerButton
          todo={todo}
          plannedMinutes={nextSessionMinutes(sessions, now)}
          withLabel
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.three,
  },
  flex: {
    flex: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  item: {
    gap: Spacing.one,
  },
  buttonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
});
