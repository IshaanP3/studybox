import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { BackupSettings } from '@/components/backup-settings';
import { CanvasSettings } from '@/components/canvas-settings';
import { FeedbackSettings } from '@/components/feedback';
import { Field, TextField } from '@/components/form-field';
import { GlassCard } from '@/components/glass-card';
import { Screen } from '@/components/screen';
import { ReminderSettings } from '@/components/reminder-settings';
import { SampleDataSettings } from '@/components/sample-data-settings';
import { SavedPlacesSettings } from '@/components/saved-places-settings';
import { SemesterSettings } from '@/components/semester-settings';
import { LoadingCard, MessageCard } from '@/components/status-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { findPlace } from '@/lib/google-places';
import { learnedPrep, morningsToGo } from '@/lib/prep-time';
import { parseSettingsInput, type PlannerSettings, type SettingsInputErrors } from '@/lib/schedule';
import { useMornings } from '@/state/morning-context';
import { usePlanner } from '@/state/planner-context';

const GOOGLE_MAPS_API_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ?? '';

export default function SettingsScreen() {
  const { state, reload } = usePlanner();

  if (state.status === 'loading') {
    return (
      <Screen title="Settings" nativeTitle>
        <LoadingCard label="Loading your settings…" />
      </Screen>
    );
  }

  if (state.status === 'error') {
    return (
      <Screen title="Settings" nativeTitle>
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

  return (
    <Screen title="Settings" nativeTitle subtitle="Your mornings, reminders, and Canvas">
      <SettingsForm saved={state.settings} />
      <SavedPlacesSettings />
      <ReminderSettings saved={state.settings} />
      <SemesterSettings />
      <BackupSettings />
      <CanvasSettings saved={state.settings} />
      <FeedbackSettings />
      <SampleDataSettings />
    </Screen>
  );
}

type SaveStatus = 'idle' | 'saving' | 'saved' | 'failed';

function SettingsForm({ saved }: { saved: PlannerSettings }) {
  const theme = useTheme();
  const { updateSettings } = usePlanner();
  const { logs } = useMornings();
  const learned = learnedPrep(logs ?? []);
  const toGo = morningsToGo(logs ?? []);
  const prepHint =
    learned === null
      ? `From waking up to walking out the door. The morning popup learns your real time; ${toGo} more ${toGo === 1 ? 'morning' : 'mornings'} until the app uses it.`
      : `Learned from the morning popup: you typically take ${learned.minutes} min (last ${learned.mornings} mornings), so the app uses that instead of this number.`;
  const [homeAddress, setHomeAddress] = useState(saved.homeAddress);
  const [prepMinutes, setPrepMinutes] = useState(String(saved.prepMinutes));
  const [bufferMinutes, setBufferMinutes] = useState(String(saved.bufferMinutes));
  const [errors, setErrors] = useState<SettingsInputErrors>({});
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');

  // Any edit means the "Saved" message no longer describes what's on screen.
  const edit = (setter: (text: string) => void) => (text: string) => {
    setter(text);
    setSaveStatus('idle');
  };

  const save = async () => {
    const result = parseSettingsInput({ homeAddress, prepMinutes, bufferMinutes });
    if ('errors' in result) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setSaveStatus('saving');
    // Look the address up again only when it changed or was never confirmed.
    let homePlace = result.settings.homeAddress === saved.homeAddress ? saved.homePlace : null;
    if (homePlace === null && GOOGLE_MAPS_API_KEY !== '') {
      try {
        homePlace = await findPlace(result.settings.homeAddress, GOOGLE_MAPS_API_KEY);
      } catch (error) {
        setErrors({
          homeAddress:
            error instanceof Error ? error.message : "Google couldn't look up that address.",
        });
        setSaveStatus('idle');
        return;
      }
    }
    try {
      await updateSettings({ ...saved, ...result.settings, homePlace });
      setSaveStatus('saved');
    } catch {
      setSaveStatus('failed');
    }
  };

  return (
    <GlassCard style={styles.form}>
      <Field
        label="Where you leave from"
        error={errors.homeAddress}
        hint="Your dorm or apartment address. Used to work out your walk.">
        <TextField
          value={homeAddress}
          onChangeText={edit(setHomeAddress)}
          placeholder="1010 W Green St, Urbana, IL"
          autoCapitalize="words"
          autoCorrect={false}
          textContentType="fullStreetAddress"
          hasError={errors.homeAddress !== undefined}
          accessibilityLabel="Home address"
        />
        {saved.homePlace !== null && homeAddress.trim() === saved.homeAddress && (
          <ThemedText type="small" themeColor="textSecondary" accessibilityLiveRegion="polite">
            Google found: {saved.homePlace.formattedAddress}. If that isn&apos;t your home, add more
            detail, like the building name or ZIP code, and save again.
          </ThemedText>
        )}
      </Field>

      <Field label="Time to get ready (minutes)" error={errors.prepMinutes} hint={prepHint}>
        <TextField
          value={prepMinutes}
          onChangeText={edit(setPrepMinutes)}
          keyboardType="number-pad"
          hasError={errors.prepMinutes !== undefined}
          accessibilityLabel="Minutes to get ready"
        />
      </Field>

      <Field
        label="Arrive early by (minutes)"
        error={errors.bufferMinutes}
        hint="Extra time so you're not walking in right as class starts.">
        <TextField
          value={bufferMinutes}
          onChangeText={edit(setBufferMinutes)}
          keyboardType="number-pad"
          hasError={errors.bufferMinutes !== undefined}
          accessibilityLabel="Minutes to arrive early"
        />
      </Field>

      <ActionButton label="Save" onPress={save} busy={saveStatus === 'saving'} />

      {saveStatus === 'saved' && (
        <ThemedText themeColor="textSecondary" accessibilityLiveRegion="polite">
          Saved. Your Day screen is updated.
        </ThemedText>
      )}
      {saveStatus === 'failed' && (
        <ThemedText style={{ color: theme.danger }} accessibilityLiveRegion="polite">
          Couldn&apos;t save your settings. Try again.
        </ThemedText>
      )}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: Spacing.three,
  },
});
