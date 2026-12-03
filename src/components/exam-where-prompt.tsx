import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { TextField } from '@/components/form-field';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { buildingSuggestions } from '@/lib/campus-buildings';
import type { TodoItem } from '@/lib/todos';
import { usePlanner } from '@/state/planner-context';
import { useTodos } from '@/state/todo-context';

/**
 * Under an exam with no building: "Where is it?", which opens building buttons (your class
 * buildings first) and a box to type one. Until it has a building, the exam gets no trip.
 */
export function ExamWherePrompt({ todo }: { todo: TodoItem }) {
  const theme = useTheme();
  const { setExamLocation } = useTodos();
  const planner = usePlanner();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const classes = planner.state.status === 'ready' ? planner.state.classes : [];

  const save = (building: string) => {
    if (building.trim() === '') {
      setError('Type the building, like "Foellinger Auditorium".');
      return;
    }
    setError(null);
    setExamLocation(todo.id, building).catch(() =>
      setError('Couldn’t save the building. Try again.'),
    );
  };

  if (!open) {
    return (
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`Where is ${todo.title}? Add the building to get a trip that day.`}
        hitSlop={8}>
        <ThemedText type="smallBold" themeColor="accent">
          Where is it? Add the building to get a trip.
        </ThemedText>
      </Pressable>
    );
  }
  return (
    <View style={styles.panel}>
      <View style={styles.chips}>
        {buildingSuggestions(classes)
          .slice(0, 4)
          .map((building) => (
            <Pressable
              key={building}
              onPress={() => save(building)}
              accessibilityRole="button"
              style={[styles.chip, { borderColor: theme.border }]}>
              <ThemedText type="small">{building}</ThemedText>
            </Pressable>
          ))}
      </View>
      <TextField
        value={typed}
        onChangeText={setTyped}
        onSubmitEditing={() => save(typed)}
        placeholder="Or type the building"
        autoCapitalize="words"
        returnKeyType="done"
        accessibilityLabel={`Building for ${todo.title}`}
        hasError={error !== null}
      />
      {error !== null && (
        <ThemedText type="small" style={{ color: theme.danger }} accessibilityLiveRegion="polite">
          {error}
        </ThemedText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    borderWidth: 1,
    borderRadius: Spacing.four,
    paddingHorizontal: Spacing.three,
    minHeight: 44,
    justifyContent: 'center',
  },
});
