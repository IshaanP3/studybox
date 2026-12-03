import { SymbolView } from 'expo-symbols';
import { Fragment, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { type CancelRequest, ClassCancelBar } from '@/components/class-cancel-bar';
import { GlassCard } from '@/components/glass-card';
import { StudyNowLine } from '@/components/study-now-line';
import { StartTimerButton } from '@/components/study-timer';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useAddStudySessions, usePhoneEvents } from '@/hooks/use-study-sessions';
import { useCourseColor, useTheme } from '@/hooks/use-theme';
import { formatClockTime, formatTimeRange } from '@/lib/format';
import { planHomework } from '@/lib/homework-plan';
import { tripMeetings } from '@/lib/places';
import { type ClassDay, startOfDay } from '@/lib/schedule';
import { pickStudyNow } from '@/lib/study-now';
import {
  buildTimeline,
  isPast,
  type TimelineItem,
  type TimelineKind,
  type TripTimes,
} from '@/lib/timeline';
import { examEvents } from '@/lib/todos';
import { usePlanner } from '@/state/planner-context';
import { useTodos } from '@/state/todo-context';

type TimelineIcon =
  | 'alarm'
  | 'door.left.hand.open'
  | 'graduationcap.fill'
  | 'pencil'
  | 'book.fill'
  | 'sparkles'
  | 'flag.fill'
  | 'calendar';

const ICONS: Record<TimelineKind, TimelineIcon> = {
  wake: 'alarm',
  leave: 'door.left.hand.open',
  class: 'graduationcap.fill',
  exam: 'pencil',
  study: 'book.fill',
  suggested: 'sparkles',
  due: 'flag.fill',
  event: 'calendar',
};

/**
 * The whole day in time order, under the trip card: waking up and leaving, classes and exams,
 * study sessions (added, or suggested with an Add button), what's due, and other calendar
 * events in grey. On today, what's over is dimmed and a "Now" line shows where you are.
 */
export function DayTimeline({
  classDay,
  trip,
  now,
}: {
  classDay: ClassDay;
  trip: TripTimes | null;
  now: Date;
}) {
  const theme = useTheme();
  const courseColorOf = useCourseColor();
  const planner = usePlanner();
  const { state } = useTodos();
  const calendar = usePhoneEvents();
  const { add, addingId, message } = useAddStudySessions();

  const todos = state.status === 'ready' ? state.todos : [];
  const classes =
    planner.state.status === 'ready'
      ? tripMeetings(planner.state.classes, planner.state.places)
      : [];
  const events = calendar.status === 'ready' ? calendar.data : [];
  const [cancelRequest, setCancelRequest] = useState<CancelRequest | null>(null);
  // A class row can be tapped to cancel it for this day; exams and saved-place routines can't.
  const meetingOf = (item: TimelineItem) =>
    item.kind === 'class'
      ? classDay.classes.find(
          (meeting) => `class-${meeting.id}` === item.id && !meeting.id.startsWith('visit-'),
        )
      : undefined;
  const items = buildTimeline({
    classDay,
    examIds: new Set(examEvents(todos).map((exam) => exam.id)),
    todos,
    plan: planHomework({
      todos,
      classes,
      calendarBusy: events,
      now,
      semester: planner.state.status === 'ready' ? planner.state.semester : undefined,
    }),
    phoneEvents: events,
    trip,
  });
  const isToday = startOfDay(classDay.date).getTime() === startOfDay(now).getTime();
  const studyNow = isToday ? pickStudyNow(items, now) : null;
  // The "Now" line goes before the first thing still to come, once something is over.
  const nowIndex = isToday ? items.findIndex((item) => !isPast(item, now)) : -1;
  const showNow = nowIndex > 0 || (isToday && nowIndex === -1 && items.length > 0);

  // Classes and coursework in their course's color; waking up and leaving are key times
  // (orange); other calendar events stay neutral.
  const colorOf = (item: TimelineItem): string => {
    switch (item.kind) {
      case 'class':
        return courseColorOf(item.title);
      case 'exam':
      case 'study':
      case 'suggested':
      case 'due':
        return courseColorOf(item.todo?.course || item.title);
      case 'event':
        return theme.textSecondary;
      case 'wake':
      case 'leave':
        return theme.accent;
    }
  };

  return (
    <GlassCard style={styles.card}>
      <View style={styles.header}>
        <SymbolView name="list.bullet.below.rectangle" size={18} tintColor={theme.textSecondary} />
        <ThemedText type="smallBold" accessibilityRole="header">
          Timeline
        </ThemedText>
        {calendar.status === 'loading' && <ActivityIndicator style={styles.spinner} />}
      </View>
      {calendar.status === 'error' && (
        <ThemedText type="small" themeColor="textSecondary">
          {calendar.message} Other calendar events aren&apos;t shown until then.
        </ThemedText>
      )}
      {items.length === 0 && (
        <ThemedText type="small" themeColor="textSecondary">
          Nothing planned for this day.
        </ThemedText>
      )}
      <ClassCancelBar request={cancelRequest} onClose={() => setCancelRequest(null)} />
      {studyNow !== null && <StudyNowLine item={studyNow} />}
      <View>
        {items.map((item, index) => {
          const past = isToday && isPast(item, now);
          const color = colorOf(item);
          const isLast = index === items.length - 1;
          return (
            <Fragment key={item.id}>
              {showNow && index === nowIndex && <NowLine now={now} />}
              <View style={[styles.row, past && styles.past]}>
                <ThemedText type="small" themeColor="textSecondary" style={styles.time}>
                  {formatClockTime(item.start)}
                </ThemedText>
                <View style={styles.rail}>
                  <View
                    style={[
                      styles.dot,
                      item.kind === 'suggested'
                        ? { borderColor: color, borderStyle: 'dashed', borderWidth: 1.5 }
                        : { backgroundColor: color },
                    ]}>
                    <SymbolView
                      name={ICONS[item.kind]}
                      size={12}
                      tintColor={item.kind === 'suggested' ? color : theme.onAccent}
                    />
                  </View>
                  {!isLast && <View style={[styles.line, { backgroundColor: theme.border }]} />}
                </View>
                <Pressable
                  disabled={meetingOf(item) === undefined}
                  onPress={() => {
                    const meeting = meetingOf(item);
                    if (meeting !== undefined) {
                      setCancelRequest({ meeting, date: classDay.date });
                    }
                  }}
                  accessibilityRole={meetingOf(item) === undefined ? undefined : 'button'}
                  accessibilityHint={
                    meetingOf(item) === undefined ? undefined : 'Cancel it for this day only'
                  }
                  style={[styles.body, item.kind === 'suggested' && styles.faded]}>
                  <ThemedText
                    type={item.kind === 'class' || item.kind === 'exam' ? 'smallBold' : 'small'}
                    style={item.kind === 'event' && { color: theme.textSecondary }}>
                    {item.title}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {[
                      item.end === null ? null : formatTimeRange(item.start, item.end),
                      item.detail || null,
                      item.kind === 'suggested' ? 'suggested' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </ThemedText>
                </Pressable>
                {(item.kind === 'study' || item.kind === 'suggested') &&
                  item.todo !== undefined &&
                  item.end !== null &&
                  !past && (
                    <StartTimerButton
                      todo={item.todo}
                      plannedMinutes={Math.round(
                        (item.end.getTime() - item.start.getTime()) / 60_000,
                      )}
                    />
                  )}
                {item.suggestion !== undefined && (
                  <Pressable
                    onPress={() => {
                      const { todo, sessions } = item.suggestion ?? {};
                      if (todo !== undefined && sessions !== undefined) {
                        add(todo, sessions).catch(() => undefined);
                      }
                    }}
                    disabled={addingId !== null}
                    accessibilityRole="button"
                    accessibilityLabel={`Add ${item.title} to your calendar`}
                    accessibilityHint={
                      item.suggestion.sessions.length > 1
                        ? `Adds all ${item.suggestion.sessions.length} sessions for ${item.suggestion.todo.title}`
                        : undefined
                    }
                    hitSlop={8}
                    style={({ pressed }) => [styles.addButton, pressed && styles.past]}>
                    {addingId === item.suggestion.todo.id ? (
                      <ActivityIndicator />
                    ) : (
                      <ThemedText type="smallBold" style={{ color: theme.accent }}>
                        Add
                      </ThemedText>
                    )}
                  </Pressable>
                )}
              </View>
            </Fragment>
          );
        })}
        {showNow && nowIndex === -1 && <NowLine now={now} />}
      </View>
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

function NowLine({ now }: { now: Date }) {
  const theme = useTheme();
  return (
    <View style={styles.nowRow} accessibilityLabel={`Now, ${formatClockTime(now)}`}>
      <ThemedText type="smallBold" style={[styles.time, { color: theme.accent }]}>
        Now
      </ThemedText>
      <View style={[styles.nowLine, { backgroundColor: theme.accent }]} />
    </View>
  );
}

const DOT_SIZE = 22;

const styles = StyleSheet.create({
  card: {
    gap: Spacing.two,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  spinner: {
    marginLeft: 'auto',
  },
  row: {
    flexDirection: 'row',
    gap: Spacing.two,
    minHeight: 52,
  },
  past: {
    opacity: 0.45,
  },
  faded: {
    opacity: 0.75,
  },
  time: {
    width: 64,
    textAlign: 'right',
    paddingTop: 2,
  },
  rail: {
    width: DOT_SIZE,
    alignItems: 'center',
  },
  dot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  line: {
    width: 2,
    flex: 1,
    marginVertical: 2,
  },
  body: {
    flex: 1,
    paddingBottom: Spacing.two,
  },
  addButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginBottom: Spacing.two,
  },
  nowLine: {
    flex: 1,
    height: 2,
    borderRadius: 1,
  },
});
