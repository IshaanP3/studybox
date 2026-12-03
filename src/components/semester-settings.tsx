import DateTimePicker from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { TextField } from '@/components/form-field';
import { GlassCard } from '@/components/glass-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatShortDate } from '@/lib/format';
import {
  dateFromKey,
  type DayOff,
  dayKey,
  FALL_2026,
  isRegistrarCalendar,
  type Semester,
  semesterProblem,
} from '@/lib/semester';
import { useAppMode } from '@/state/app-mode-context';
import { usePlanner } from '@/state/planner-context';

type DateField = 'firstDay' | 'lastClassDay' | 'readingDay' | 'finalsStart' | 'finalsEnd';

const DATE_ROWS: { field: DateField; label: string }[] = [
  { field: 'firstDay', label: 'First day of classes' },
  { field: 'lastClassDay', label: 'Last class day' },
  { field: 'readingDay', label: 'Reading day' },
  { field: 'finalsStart', label: 'Finals start' },
  { field: 'finalsEnd', label: 'Finals end' },
];

/**
 * Settings → Semester: when classes run, the days off, and classes cancelled for one day.
 * Classes don't meet on a day off or after the last class day; exams and saved places still do.
 */
export function SemesterSettings() {
  const theme = useTheme();
  const { state, setSemester, undoCancel } = usePlanner();
  const [error, setError] = useState<string | null>(null);
  // Sample mode's semester is always in session (its dates aren't real), so only days off show.
  const isSample = useAppMode().mode === 'sample';
  if (state.status !== 'ready') {
    return null;
  }
  const { semester, classes } = state;

  const save = (next: Semester) => {
    const problem = semesterProblem(next);
    setError(problem);
    if (problem === null) {
      setSemester(next).catch(() => setError('Couldn’t save the semester. Try again.'));
    }
  };
  const changeDayOff = (index: number, changes: Partial<DayOff>) =>
    save({
      ...semester,
      daysOff: semester.daysOff.map((off, i) => (i === index ? { ...off, ...changes } : off)),
    });
  const addDayOff = () => {
    const today = dayKey(new Date());
    save({
      ...semester,
      daysOff: [...semester.daysOff, { name: 'Day off', start: today, end: today }],
    });
  };
  const className = (id: string) => classes.find((c) => c.id === id)?.name ?? 'A class';

  return (
    <GlassCard style={styles.card}>
      <ThemedText type="smallBold" style={styles.heading} accessibilityRole="header">
        Semester
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {isSample
          ? 'Sample data: classes meet every week. Add a day off to see what a break looks like.'
          : isRegistrarCalendar(semester)
            ? `${semester.name} · From the Registrar · tentative`
            : `${semester.name} · edited by you`}
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        No classes on days off or after the last class day. Exams and saved places still happen.
      </ThemedText>

      {!isSample &&
        DATE_ROWS.map(({ field, label }) => (
          <DateRow
            key={field}
            label={label}
            value={semester[field]}
            onChange={(key) => save({ ...semester, [field]: key })}
          />
        ))}

      <View style={[styles.divider, { backgroundColor: theme.border }]} />
      <ThemedText type="smallBold">Days off</ThemedText>
      {semester.daysOff.length === 0 && (
        <ThemedText type="small" themeColor="textSecondary">
          No days off.
        </ThemedText>
      )}
      {semester.daysOff.map((off, index) => (
        <DayOffRow
          key={`${index}-${off.start}`}
          dayOff={off}
          onChange={(changes) => changeDayOff(index, changes)}
          onDelete={() =>
            save({ ...semester, daysOff: semester.daysOff.filter((_, i) => i !== index) })
          }
        />
      ))}
      <ActionButton label="Add a day off" variant="secondary" onPress={addDayOff} />

      {semester.cancelled.length > 0 && (
        <>
          <View style={[styles.divider, { backgroundColor: theme.border }]} />
          <ThemedText type="smallBold">Cancelled for one day</ThemedText>
          {semester.cancelled.map((c) => (
            <View key={`${c.classId}-${c.date}`} style={styles.row}>
              <ThemedText style={styles.flex}>
                {className(c.classId)} · {formatShortDate(dateFromKey(c.date))}
              </ThemedText>
              <Pressable
                onPress={() => undoCancel(c.classId, dateFromKey(c.date))}
                accessibilityRole="button"
                accessibilityLabel={`Undo cancelling ${className(c.classId)} on ${formatShortDate(dateFromKey(c.date))}`}
                hitSlop={8}>
                <ThemedText type="smallBold" themeColor="accent">
                  Undo
                </ThemedText>
              </Pressable>
            </View>
          ))}
        </>
      )}

      {error !== null && (
        <ThemedText type="small" style={{ color: theme.danger }} accessibilityLiveRegion="polite">
          {error}
        </ThemedText>
      )}
      {!isSample && !isRegistrarCalendar(semester) && (
        <ActionButton
          label="Use the Registrar’s dates"
          variant="secondary"
          onPress={() => save({ ...FALL_2026, cancelled: semester.cancelled })}
        />
      )}
    </GlassCard>
  );
}

/** One date, written out (the picker is blank on the web) with the iPhone's date picker. */
function DateRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (key: string) => void;
}) {
  const date = dateFromKey(value);
  return (
    <View style={styles.row}>
      <View style={styles.flex}>
        <ThemedText type="small" themeColor="textSecondary">
          {label}
        </ThemedText>
        <ThemedText>{formatShortDate(date)}</ThemedText>
      </View>
      <DateTimePicker
        value={date}
        mode="date"
        display="compact"
        onValueChange={(_, picked) => onChange(dayKey(picked))}
        accessibilityLabel={label}
      />
    </View>
  );
}

/** A named day off with its first and last day; the name saves when you finish typing. */
function DayOffRow({
  dayOff,
  onChange,
  onDelete,
}: {
  dayOff: DayOff;
  onChange: (changes: Partial<DayOff>) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(dayOff.name);
  return (
    <View style={styles.dayOff}>
      <View style={styles.row}>
        <View style={styles.flex}>
          <TextField
            value={name}
            onChangeText={setName}
            onEndEditing={() => onChange({ name: name.trim() })}
            onBlur={() => onChange({ name: name.trim() })}
            accessibilityLabel="Name of the day off"
          />
        </View>
        <Pressable
          onPress={onDelete}
          accessibilityRole="button"
          accessibilityLabel={`Delete ${dayOff.name}`}
          hitSlop={8}>
          <ThemedText type="smallBold" themeColor="danger">
            Delete
          </ThemedText>
        </Pressable>
      </View>
      <DateRow label="From" value={dayOff.start} onChange={(start) => onChange({ start })} />
      <DateRow label="Through" value={dayOff.end} onChange={(end) => onChange({ end })} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.two,
  },
  heading: {
    fontSize: 17,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  flex: {
    flex: 1,
    gap: Spacing.half,
  },
  dayOff: {
    gap: Spacing.one,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: Spacing.one,
  },
});
