import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { Field, TextField } from '@/components/form-field';
import { GlassCard } from '@/components/glass-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  type CourseGrade,
  DEFAULT_CUTOFFS,
  describeNeed,
  gradeProblem,
  type LetterCutoff,
  needsByLetter,
} from '@/lib/grades';
import { loadCourseGrades, saveCourseGrades } from '@/lib/storage';

/** A number typed into a field, or NaN while it's empty or not a number yet. */
function parsePercent(text: string): number {
  const trimmed = text.trim();
  return trimmed === '' ? Number.NaN : Number(trimmed);
}

const shown = (value: number) => (Number.isFinite(value) && value !== 0 ? String(value) : '');

/**
 * "What do I need on the final?": one card per course with your grade now, how much the final
 * counts, and the letter you want, answered as "You need 93.8% on the final for an A-" plus a
 * table from A down to C. Courses are saved on the phone; numbers save as you type them.
 */
export function GradesSheet({
  visible,
  onClose,
  courseCodes,
}: {
  visible: boolean;
  onClose: () => void;
  /** Course codes from To-Do (like "CS 124"), offered as one-tap courses to add. */
  courseCodes: string[];
}) {
  const theme = useTheme();
  const [grades, setGrades] = useState<CourseGrade[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newCourse, setNewCourse] = useState('');

  useEffect(() => {
    if (!visible) {
      return;
    }
    let cancelled = false;
    loadCourseGrades().then(
      (loaded) => !cancelled && setGrades(loaded),
      () => !cancelled && setError('Couldn’t load your courses. Close this and try again.'),
    );
    return () => {
      cancelled = true;
    };
  }, [visible]);

  const save = (next: CourseGrade[]) => {
    setGrades(next);
    setError(null);
    saveCourseGrades(next).catch(() => setError('Couldn’t save that. Try again.'));
  };
  const addCourse = (course: string) => {
    const name = course.trim();
    if (name === '' || grades === null) {
      return;
    }
    save([
      ...grades,
      {
        course: name,
        currentPercent: 0,
        finalWeightPercent: 0,
        goal: 'A',
        cutoffs: DEFAULT_CUTOFFS,
      },
    ]);
    setNewCourse('');
  };
  const notAdded = courseCodes.filter(
    (code) => !(grades ?? []).some((grade) => grade.course.toLowerCase() === code.toLowerCase()),
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}>
      <View style={[styles.sheet, { backgroundColor: theme.background }]}>
        <View style={styles.header}>
          <ThemedText type="subtitle" accessibilityRole="header" style={styles.flex}>
            Grades
          </ThemedText>
          <Pressable onPress={onClose} accessibilityRole="button" hitSlop={8} style={styles.done}>
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              Done
            </ThemedText>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <ThemedText type="small" themeColor="textSecondary">
            What you need on each final for the grade you want. Your grade now counts for the rest.
          </ThemedText>
          {error !== null && (
            <ThemedText style={{ color: theme.danger }} accessibilityLiveRegion="polite">
              {error}
            </ThemedText>
          )}
          {grades !== null && grades.length === 0 && (
            <ThemedText themeColor="textSecondary">
              Add a course to see what you need on its final.
            </ThemedText>
          )}
          {grades?.map((grade, index) => (
            <CourseCard
              key={`${index}-${grade.course}`}
              grade={grade}
              onChange={(changed) => save(grades.map((g, i) => (i === index ? changed : g)))}
              onDelete={() => save(grades.filter((_, i) => i !== index))}
            />
          ))}

          {grades !== null && (
            <GlassCard style={styles.card}>
              <ThemedText type="smallBold">Add a course</ThemedText>
              {notAdded.length > 0 && (
                <View style={styles.chips}>
                  {notAdded.map((code) => (
                    <Chip key={code} label={code} onPress={() => addCourse(code)} />
                  ))}
                </View>
              )}
              <View style={styles.row}>
                <View style={styles.flex}>
                  <TextField
                    value={newCourse}
                    onChangeText={setNewCourse}
                    onSubmitEditing={() => addCourse(newCourse)}
                    placeholder="Another course, like STAT 200"
                    autoCapitalize="characters"
                    accessibilityLabel="Course to add"
                  />
                </View>
                <ActionButton
                  label="Add"
                  variant="secondary"
                  onPress={() => addCourse(newCourse)}
                  disabled={newCourse.trim() === ''}
                />
              </View>
            </GlassCard>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

/** One course: the numbers, the goal letter, the answer, and what each letter needs. */
function CourseCard({
  grade,
  onChange,
  onDelete,
}: {
  grade: CourseGrade;
  onChange: (grade: CourseGrade) => void;
  onDelete: () => void;
}) {
  const theme = useTheme();
  const [now, setNow] = useState(shown(grade.currentPercent));
  const [weight, setWeight] = useState(shown(grade.finalWeightPercent));
  const [editingCutoffs, setEditingCutoffs] = useState(false);

  const current = parsePercent(now);
  const finalWeight = parsePercent(weight);
  const working = { ...grade, currentPercent: current, finalWeightPercent: finalWeight };
  const nowError =
    now.trim() !== '' && (!Number.isFinite(current) || current < 0 || current > 120)
      ? 'Your grade now should be a percent, like 88.4.'
      : undefined;
  const weightError =
    weight.trim() !== '' && (!Number.isFinite(finalWeight) || finalWeight <= 0 || finalWeight > 100)
      ? 'How much the final counts should be from 1 to 100, like 30.'
      : undefined;
  const complete = now.trim() !== '' && weight.trim() !== '' && !nowError && !weightError;
  const problem = complete ? gradeProblem(working) : null;
  const needs = complete && problem === null ? needsByLetter(working) : [];
  const goalNeed = needs.find((need) => need.letter === grade.goal);
  const goalLetters = grade.cutoffs.filter((cutoff) => cutoff.min >= 73);

  // Numbers are saved once they make sense, so a half-typed number never overwrites a good one.
  const saveNumbers = (nextNow: string, nextWeight: string) => {
    const c = parsePercent(nextNow);
    const w = parsePercent(nextWeight);
    if (Number.isFinite(c) && Number.isFinite(w) && c >= 0 && c <= 120 && w > 0 && w <= 100) {
      onChange({ ...grade, currentPercent: c, finalWeightPercent: w });
    }
  };

  return (
    <GlassCard style={styles.card}>
      <View style={styles.row}>
        <ThemedText
          type="smallBold"
          style={[styles.flex, styles.courseName]}
          accessibilityRole="header">
          {grade.course}
        </ThemedText>
        <Pressable
          onPress={onDelete}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${grade.course}`}
          hitSlop={8}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            Remove
          </ThemedText>
        </Pressable>
      </View>
      <View style={styles.row}>
        <View style={styles.flex}>
          <Field label="Your grade now %" error={nowError}>
            <TextField
              value={now}
              onChangeText={(text) => {
                setNow(text);
                saveNumbers(text, weight);
              }}
              keyboardType="decimal-pad"
              placeholder="88.4"
              hasError={nowError !== undefined}
              accessibilityLabel={`${grade.course}: your grade now, in percent`}
            />
          </Field>
        </View>
        <View style={styles.flex}>
          <Field label="Final counts %" error={weightError}>
            <TextField
              value={weight}
              onChangeText={(text) => {
                setWeight(text);
                saveNumbers(now, text);
              }}
              keyboardType="decimal-pad"
              placeholder="30"
              hasError={weightError !== undefined}
              accessibilityLabel={`${grade.course}: how much the final counts, in percent`}
            />
          </Field>
        </View>
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        The grade you want
      </ThemedText>
      <View style={styles.chips} accessibilityRole="radiogroup">
        {goalLetters.map((cutoff) => (
          <Chip
            key={cutoff.letter}
            label={cutoff.letter}
            selected={cutoff.letter === grade.goal}
            onPress={() => onChange({ ...grade, goal: cutoff.letter })}
            accessibilityLabel={`Aim for ${cutoff.letter} in ${grade.course}`}
          />
        ))}
      </View>

      {!complete && !nowError && !weightError && (
        <ThemedText type="small" themeColor="textSecondary">
          Type your grade now and how much the final counts to see what you need.
        </ThemedText>
      )}
      {problem !== null && (
        <ThemedText type="small" style={{ color: theme.danger }}>
          {problem}
        </ThemedText>
      )}
      {goalNeed !== undefined && (
        <ThemedText type="smallBold" style={styles.answer} accessibilityLiveRegion="polite">
          {describeNeed(working, goalNeed)}
        </ThemedText>
      )}
      {needs.length > 0 && (
        <View style={styles.table}>
          {needs.map((need) => (
            <View key={need.letter} style={styles.tableRow}>
              <ThemedText type="smallBold" style={styles.letter}>
                {need.letter}
              </ThemedText>
              <ThemedText
                type="small"
                style={[
                  styles.flex,
                  need.status === 'out-of-reach' && { color: theme.textSecondary },
                  need.status === 'locked-in' && { color: theme.success },
                ]}>
                {need.status === 'locked-in'
                  ? 'Locked in'
                  : need.status === 'out-of-reach'
                    ? 'Out of reach'
                    : `Needs ${need.needed}% on the final`}
              </ThemedText>
            </View>
          ))}
        </View>
      )}

      <Pressable
        onPress={() => setEditingCutoffs((open) => !open)}
        accessibilityRole="button"
        accessibilityState={{ expanded: editingCutoffs }}
        hitSlop={8}>
        <ThemedText type="smallBold" themeColor="accent">
          {editingCutoffs ? 'Done editing cutoffs' : 'Edit cutoffs (if your syllabus differs)'}
        </ThemedText>
      </Pressable>
      {editingCutoffs && (
        <CutoffEditor
          course={grade.course}
          cutoffs={grade.cutoffs}
          onChange={(cutoffs) => onChange({ ...grade, cutoffs })}
        />
      )}
    </GlassCard>
  );
}

/** Each letter's minimum, for a course whose syllabus uses its own (A- at 88, say). */
function CutoffEditor({
  course,
  cutoffs,
  onChange,
}: {
  course: string;
  cutoffs: LetterCutoff[];
  onChange: (cutoffs: LetterCutoff[]) => void;
}) {
  const [texts, setTexts] = useState(cutoffs.map((cutoff) => String(cutoff.min)));
  const parsed = texts.map(parsePercent);
  const outOfOrder = parsed.some(
    (min, i) => !Number.isFinite(min) || (i > 0 && min >= parsed[i - 1]),
  );
  return (
    <View style={styles.table}>
      {cutoffs.map((cutoff, index) => (
        <View key={cutoff.letter} style={styles.tableRow}>
          <ThemedText type="smallBold" style={styles.letter}>
            {cutoff.letter}
          </ThemedText>
          <View style={styles.cutoffField}>
            <TextField
              value={texts[index]}
              onChangeText={(text) => {
                const next = texts.map((t, i) => (i === index ? text : t));
                setTexts(next);
                const mins = next.map(parsePercent);
                const ok = mins.every(
                  (min, i) => Number.isFinite(min) && (i === 0 || min < mins[i - 1]),
                );
                if (ok) {
                  onChange(cutoffs.map((c, i) => ({ ...c, min: mins[i] })));
                }
              }}
              keyboardType="decimal-pad"
              accessibilityLabel={`${course}: lowest percent for ${cutoff.letter}`}
            />
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            % and up
          </ThemedText>
        </View>
      ))}
      {outOfOrder && (
        <Field label="" error="Each letter has to need less than the one above it.">
          <View />
        </Field>
      )}
      <Pressable
        onPress={() => {
          setTexts(DEFAULT_CUTOFFS.map((cutoff) => String(cutoff.min)));
          onChange(DEFAULT_CUTOFFS);
        }}
        accessibilityRole="button"
        hitSlop={8}>
        <ThemedText type="small" themeColor="accent">
          Back to 93 / 90 / 87…
        </ThemedText>
      </Pressable>
    </View>
  );
}

function Chip({
  label,
  selected = false,
  onPress,
  accessibilityLabel,
}: {
  label: string;
  selected?: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={selected ? 'radio' : 'button'}
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.chip,
        { borderColor: selected ? theme.accent : theme.border },
        selected && { backgroundColor: theme.accent },
      ]}>
      <ThemedText type="smallBold" style={{ color: selected ? theme.onAccent : theme.text }}>
        {label}
      </ThemedText>
    </Pressable>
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
  card: {
    gap: Spacing.two,
  },
  courseName: {
    fontSize: 17,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: Spacing.three,
    borderWidth: 1.5,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  answer: {
    fontSize: 17,
  },
  table: {
    gap: Spacing.one,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  letter: {
    width: 32,
  },
  cutoffField: {
    width: 80,
  },
});
