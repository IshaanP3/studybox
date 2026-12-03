import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useRef, useState } from 'react';
import {
  FlatList,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';

import { type CancelRequest, canCancel, ClassCancelBar } from '@/components/class-cancel-bar';
import { GlassCard } from '@/components/glass-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useCourseColor, useTheme } from '@/hooks/use-theme';
import {
  blockSpan,
  CALENDAR_END_HOUR,
  CALENDAR_START_HOUR,
  layoutDay,
  startOfWeek,
} from '@/lib/calendar';
import { formatMinutesOfDay, formatShortDate, relativeDayName } from '@/lib/format';
import {
  addDays,
  classDayOn,
  type ClassMeeting,
  type DatedEvent,
  startOfDay,
  WEEKDAYS,
} from '@/lib/schedule';
import type { Semester } from '@/lib/semester';

const HOUR_HEIGHT = 52;
const GRID_HEIGHT = (CALENDAR_END_HOUR - CALENDAR_START_HOUR) * HOUR_HEIGHT;
const LABEL_WIDTH = 44;
/** How far you can swipe back and ahead. */
const DAYS_BACK = 60;
const DAYS_AHEAD = 150;
const WEEKS_BACK = 10;
const WEEKS_AHEAD = 22;

type CalendarMode = 'day' | 'week';

type ClassCalendarProps = {
  classes: ClassMeeting[];
  exams: DatedEvent[];
  /** Semester dates: no classes on days off or cancelled dates. */
  semester?: Semester;
  now: Date;
  onPressClass: (meeting: ClassMeeting) => void;
  onPressExam: (exam: DatedEvent) => void;
};

/** Classes (and exams) on a swipeable calendar, by day or by week, like the Calendar app. */
export function ClassCalendar({
  classes,
  exams,
  semester,
  now,
  onPressClass,
  onPressExam,
}: ClassCalendarProps) {
  const theme = useTheme();
  const [mode, setMode] = useState<CalendarMode>('day');
  const [width, setWidth] = useState(0);
  const [pageIndex, setPageIndex] = useState(mode === 'day' ? DAYS_BACK : WEEKS_BACK);
  const listRef = useRef<FlatList<number>>(null);

  const today = startOfDay(now);
  const examById = new Map(exams.map((exam) => [exam.id, exam]));
  const pages =
    mode === 'day'
      ? Array.from({ length: DAYS_BACK + DAYS_AHEAD + 1 }, (_, index) => index - DAYS_BACK)
      : Array.from({ length: WEEKS_BACK + WEEKS_AHEAD + 1 }, (_, index) => index - WEEKS_BACK);
  const todayIndex = mode === 'day' ? DAYS_BACK : WEEKS_BACK;
  const pageDate = (offset: number) =>
    mode === 'day' ? addDays(today, offset) : addDays(startOfWeek(today), offset * 7);

  const meetingsOn = (date: Date) => classDayOn(date, classes, exams, semester).classes;
  const [cancelRequest, setCancelRequest] = useState<CancelRequest | null>(null);
  const askCancel = (meeting: ClassMeeting, date: Date) => {
    if (canCancel(meeting, examById)) {
      Haptics.selectionAsync().catch(() => undefined);
      setCancelRequest({ meeting, date });
    }
  };
  const pressMeeting = (meeting: ClassMeeting) => {
    const exam = examById.get(meeting.id);
    if (exam !== undefined) {
      onPressExam(exam);
    } else {
      onPressClass(meeting);
    }
  };

  const switchMode = (next: CalendarMode) => {
    if (next !== mode) {
      Haptics.selectionAsync().catch(() => undefined);
      setMode(next);
      setPageIndex(next === 'day' ? DAYS_BACK : WEEKS_BACK);
    }
  };

  const goTo = (index: number) => {
    const clamped = Math.min(Math.max(index, 0), pages.length - 1);
    listRef.current?.scrollToIndex({ index: clamped, animated: true });
    setPageIndex(clamped);
  };

  // Keeps the header in step with whichever page a swipe lands on.
  const onSwipeEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (width > 0) {
      setPageIndex(Math.round(event.nativeEvent.contentOffset.x / width));
    }
  };

  const shownDate = pageDate(pages[pageIndex] ?? 0);
  const title =
    mode === 'day'
      ? `${relativeDayName(shownDate, now)} · ${formatShortDate(shownDate)}`
      : `${formatShortDate(shownDate)} – ${formatShortDate(addDays(shownDate, 6))}`;

  const measure = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);

  return (
    <GlassCard style={styles.card}>
      <View style={styles.controls}>
        <View style={[styles.segmented, { borderColor: theme.border }]} accessibilityRole="tablist">
          {(['day', 'week'] as const).map((option) => (
            <Pressable
              key={option}
              onPress={() => switchMode(option)}
              accessibilityRole="tab"
              accessibilityState={{ selected: mode === option }}
              style={[styles.segment, mode === option && { backgroundColor: theme.accent }]}>
              <ThemedText
                type="smallBold"
                style={{ color: mode === option ? theme.onAccent : theme.textSecondary }}>
                {option === 'day' ? 'Day' : 'Week'}
              </ThemedText>
            </Pressable>
          ))}
        </View>
        <View style={styles.navigation}>
          <IconButton icon="chevron.left" label="Previous" onPress={() => goTo(pageIndex - 1)} />
          <Pressable
            onPress={() => goTo(todayIndex)}
            accessibilityRole="button"
            style={[styles.todayButton, { borderColor: theme.accent }]}>
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              Today
            </ThemedText>
          </Pressable>
          <IconButton icon="chevron.right" label="Next" onPress={() => goTo(pageIndex + 1)} />
        </View>
      </View>
      <ThemedText type="smallBold" style={styles.title} accessibilityRole="header">
        {title}
      </ThemedText>
      <ClassCancelBar request={cancelRequest} onClose={() => setCancelRequest(null)} />

      <View onLayout={measure}>
        {width > 0 && (
          <FlatList
            key={mode}
            ref={listRef}
            data={pages}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={todayIndex}
            getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
            onMomentumScrollEnd={onSwipeEnd}
            keyExtractor={(offset) => `${mode}:${offset}`}
            windowSize={3}
            initialNumToRender={1}
            renderItem={({ item: offset }) => {
              const date = pageDate(offset);
              return (
                <View style={{ width }}>
                  {mode === 'day' ? (
                    <TimeGrid>
                      <DayColumn
                        meetings={meetingsOn(date)}
                        examIds={examById}
                        width={width - LABEL_WIDTH}
                        nowMinutes={isSameDay(date, now) ? minutesOf(now) : null}
                        onPress={pressMeeting}
                        onLongPress={(meeting) => askCancel(meeting, date)}
                      />
                    </TimeGrid>
                  ) : (
                    <WeekPage
                      weekStart={date}
                      width={width}
                      now={now}
                      meetingsOn={meetingsOn}
                      examIds={examById}
                      onPress={pressMeeting}
                      onLongPress={askCancel}
                    />
                  )}
                </View>
              );
            }}
          />
        )}
      </View>
    </GlassCard>
  );
}

function isSameDay(a: Date, b: Date): boolean {
  return startOfDay(a).getTime() === startOfDay(b).getTime();
}

function minutesOf(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

function IconButton({
  icon,
  label,
  onPress,
}: {
  icon: 'chevron.left' | 'chevron.right';
  label: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}>
      <SymbolView name={icon} size={16} tintColor={theme.accent} />
    </Pressable>
  );
}

/** Hour labels down the left and faint lines across, with the day columns on top. */
function TimeGrid({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  const hours = Array.from(
    { length: CALENDAR_END_HOUR - CALENDAR_START_HOUR },
    (_, index) => CALENDAR_START_HOUR + index,
  );
  return (
    <View style={[styles.grid, { height: GRID_HEIGHT }]}>
      {hours.map((hour, index) => (
        <View
          key={hour}
          style={[styles.hourRow, { top: index * HOUR_HEIGHT, borderColor: theme.border }]}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.hourLabel}>
            {formatMinutesOfDay(hour * 60).replace(':00', '')}
          </ThemedText>
        </View>
      ))}
      <View style={styles.columns}>{children}</View>
    </View>
  );
}

function DayColumn({
  meetings,
  examIds,
  width,
  nowMinutes,
  compact = false,
  onPress,
  onLongPress,
}: {
  meetings: ClassMeeting[];
  examIds: Map<string, DatedEvent>;
  width: number;
  nowMinutes: number | null;
  compact?: boolean;
  onPress: (meeting: ClassMeeting) => void;
  onLongPress?: (meeting: ClassMeeting) => void;
}) {
  const theme = useTheme();
  const courseColorOf = useCourseColor();
  const nowTop =
    nowMinutes === null
      ? null
      : blockSpan({ startMinutes: nowMinutes, endMinutes: nowMinutes }).top;

  return (
    <View style={{ width, height: GRID_HEIGHT }}>
      {layoutDay(meetings).map(({ meeting, column, columns }) => {
        const span = blockSpan(meeting);
        const isExam = examIds.has(meeting.id);
        const color = isExam ? theme.danger : courseColorOf(meeting.name);
        const blockWidth = width / columns;
        return (
          <Pressable
            key={`${meeting.id}:${meeting.startMinutes}`}
            onPress={() => onPress(meeting)}
            onLongPress={onLongPress && (() => onLongPress(meeting))}
            accessibilityHint={
              onLongPress && !isExam ? 'Long-press to cancel it for this day only' : undefined
            }
            accessibilityRole="button"
            accessibilityLabel={`${isExam ? 'Exam: ' : ''}${meeting.name}, ${formatMinutesOfDay(meeting.startMinutes)} to ${formatMinutesOfDay(meeting.endMinutes)}, ${meeting.building || 'no location'}`}
            style={({ pressed }) => [
              styles.block,
              {
                top: span.top * GRID_HEIGHT + 1,
                height: span.height * GRID_HEIGHT - 2,
                left: column * blockWidth + 1,
                width: blockWidth - 3,
                backgroundColor: `${color}33`,
                borderLeftColor: color,
              },
              pressed && styles.pressed,
            ]}>
            <ThemedText
              type="smallBold"
              numberOfLines={compact ? 3 : 1}
              style={[styles.blockTitle, compact && styles.compactText]}>
              {isExam && !compact ? 'Exam · ' : ''}
              {meeting.name}
            </ThemedText>
            {!compact && (
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                {formatMinutesOfDay(meeting.startMinutes)}–{formatMinutesOfDay(meeting.endMinutes)}
                {meeting.building ? ` · ${meeting.building}` : ''}
              </ThemedText>
            )}
          </Pressable>
        );
      })}
      {nowTop !== null && nowTop > 0 && nowTop < 1 && (
        <View
          pointerEvents="none"
          style={[styles.nowLine, { top: nowTop * GRID_HEIGHT, backgroundColor: theme.accent }]}>
          <View style={[styles.nowDot, { backgroundColor: theme.accent }]} />
        </View>
      )}
    </View>
  );
}

function WeekPage({
  weekStart,
  width,
  now,
  meetingsOn,
  examIds,
  onPress,
  onLongPress,
}: {
  weekStart: Date;
  width: number;
  now: Date;
  meetingsOn: (date: Date) => ClassMeeting[];
  examIds: Map<string, DatedEvent>;
  onPress: (meeting: ClassMeeting) => void;
  onLongPress: (meeting: ClassMeeting, date: Date) => void;
}) {
  const theme = useTheme();
  const columnWidth = (width - LABEL_WIDTH) / 7;
  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
  return (
    <View>
      <View style={[styles.weekHeader, { paddingLeft: LABEL_WIDTH }]}>
        {days.map((day) => {
          const isToday = isSameDay(day, now);
          return (
            <View key={day.getTime()} style={[styles.weekDay, { width: columnWidth }]}>
              <ThemedText type="small" themeColor="textSecondary">
                {WEEKDAYS.find((weekday) => weekday.day === day.getDay())?.short}
              </ThemedText>
              <View style={[styles.weekDate, isToday && { backgroundColor: theme.accent }]}>
                <ThemedText type="smallBold" style={isToday && { color: theme.onAccent }}>
                  {day.getDate()}
                </ThemedText>
              </View>
            </View>
          );
        })}
      </View>
      <TimeGrid>
        {days.map((day) => (
          <DayColumn
            key={day.getTime()}
            meetings={meetingsOn(day)}
            examIds={examIds}
            width={columnWidth}
            nowMinutes={isSameDay(day, now) ? minutesOf(now) : null}
            compact
            onPress={onPress}
            onLongPress={(meeting) => onLongPress(meeting, day)}
          />
        ))}
      </TimeGrid>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.two,
    paddingHorizontal: Spacing.two,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  segmented: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 18,
    overflow: 'hidden',
  },
  segment: {
    paddingHorizontal: Spacing.three,
    minHeight: 36,
    justifyContent: 'center',
  },
  navigation: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  todayButton: {
    borderWidth: 1.5,
    borderRadius: 16,
    paddingHorizontal: Spacing.three,
    minHeight: 34,
    justifyContent: 'center',
  },
  iconButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 17,
    paddingHorizontal: Spacing.one,
  },
  grid: {
    position: 'relative',
  },
  hourRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: HOUR_HEIGHT,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  hourLabel: {
    width: LABEL_WIDTH - 6,
    fontSize: 11,
    lineHeight: 14,
    marginTop: -7,
  },
  columns: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: LABEL_WIDTH,
    right: 0,
    flexDirection: 'row',
  },
  block: {
    position: 'absolute',
    borderLeftWidth: 3,
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 3,
    overflow: 'hidden',
  },
  blockTitle: {
    fontSize: 13,
    lineHeight: 16,
  },
  compactText: {
    fontSize: 10,
    lineHeight: 12,
  },
  nowLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 2,
  },
  nowDot: {
    position: 'absolute',
    left: -4,
    top: -3,
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  weekHeader: {
    flexDirection: 'row',
    marginBottom: Spacing.one,
  },
  weekDay: {
    alignItems: 'center',
    gap: 2,
  },
  weekDate: {
    minWidth: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
});
