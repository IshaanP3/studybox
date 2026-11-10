import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { Field, TextField } from '@/components/form-field';
import { GlassCard } from '@/components/glass-card';
import { DaysPicker, TimeRangeFields } from '@/components/schedule-fields';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { type ClassInputErrors, type ClassMeeting, validateClassInput } from '@/lib/schedule';

const DEFAULT_START_MINUTES = 9 * 60;
const DEFAULT_END_MINUTES = 9 * 60 + 50;

type ClassFormProps = {
  /** A saved class to edit; leave out to add a new one. */
  initial?: Omit<ClassMeeting, 'id'>;
  onSave: (meeting: Omit<ClassMeeting, 'id'>) => Promise<void>;
  onCancel: () => void;
};

export function ClassForm({ initial, onSave, onCancel }: ClassFormProps) {
  const theme = useTheme();
  const [name, setName] = useState(initial?.name ?? '');
  const [building, setBuilding] = useState(initial?.building ?? '');
  const [days, setDays] = useState<number[]>(initial?.days ?? []);
  const [startMinutes, setStartMinutes] = useState(initial?.startMinutes ?? DEFAULT_START_MINUTES);
  const [endMinutes, setEndMinutes] = useState(initial?.endMinutes ?? DEFAULT_END_MINUTES);
  const [errors, setErrors] = useState<ClassInputErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const meeting = {
      name: name.trim(),
      building: building.trim(),
      days,
      startMinutes,
      endMinutes,
    };
    const inputErrors = validateClassInput(meeting);
    setErrors(inputErrors);
    if (Object.keys(inputErrors).length > 0) {
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      await onSave(meeting);
    } catch {
      setSaveError("Couldn't save the class. Try again.");
      setSaving(false);
    }
  };

  return (
    <GlassCard style={styles.form}>
      <ThemedText type="smallBold" style={styles.heading}>
        {initial === undefined ? 'New class' : 'Edit class'}
      </ThemedText>

      <Field label="Name" error={errors.name}>
        <TextField
          value={name}
          onChangeText={setName}
          placeholder="CS 124"
          autoCapitalize="characters"
          returnKeyType="next"
          hasError={errors.name !== undefined}
          accessibilityLabel="Class name"
        />
      </Field>

      <Field
        label="Building"
        error={errors.building}
        hint="Used to look up your walk, so use the building's real name.">
        <TextField
          value={building}
          onChangeText={setBuilding}
          placeholder="Siebel Center"
          autoCapitalize="words"
          hasError={errors.building !== undefined}
          accessibilityLabel="Building"
        />
      </Field>

      <Field label="Days" error={errors.days}>
        <DaysPicker days={days} onChange={setDays} />
      </Field>

      <Field label="Time" error={errors.time}>
        <TimeRangeFields
          startMinutes={startMinutes}
          endMinutes={endMinutes}
          onChangeStart={setStartMinutes}
          onChangeEnd={setEndMinutes}
        />
      </Field>

      {saveError !== null && (
        <ThemedText type="small" style={{ color: theme.danger }}>
          {saveError}
        </ThemedText>
      )}

      <View style={styles.buttons}>
        <ActionButton
          label={initial === undefined ? 'Save class' : 'Save changes'}
          onPress={save}
          busy={saving}
        />
        <ActionButton label="Cancel" variant="secondary" onPress={onCancel} />
      </View>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: Spacing.three,
  },
  heading: {
    fontSize: 17,
  },
  buttons: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
});
