import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { DetailsToggle } from '@/components/details-toggle';
import { GlassCard } from '@/components/glass-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAppMode } from '@/state/app-mode-context';

/** Switches to a made-up student's week (to hand the phone to someone) and back. */
export function SampleDataSettings() {
  const theme = useTheme();
  const { mode, enterSample, exitSample, showWelcomeAgain } = useAppMode();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isSample = mode === 'sample';

  const toggle = async () => {
    setBusy(true);
    setError(null);
    try {
      await (isSample ? exitSample() : enterSample());
    } catch {
      setError('Couldn’t switch. Try again.');
      setBusy(false);
    }
  };

  return (
    <GlassCard style={styles.card}>
      <ThemedText type="smallBold" style={styles.heading} accessibilityRole="header">
        Sample data
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {isSample
          ? 'A made-up student’s week. Exit to get your own data back.'
          : 'Fill the app with a made-up week for a classmate to try.'}
      </ThemedText>
      {!isSample && (
        <DetailsToggle details="Letting a classmate try the app? Sample data fills it with a made-up student’s week. Your own data stays safe, and nothing is added to your calendar or sent as a notification. Exit brings your classes and to-dos back exactly as you left them." />
      )}
      <View style={styles.buttons}>
        <ActionButton
          label={isSample ? 'Exit sample data' : 'Show sample data'}
          variant={isSample ? 'primary' : 'secondary'}
          busy={busy}
          onPress={toggle}
        />
        <ActionButton
          label="Show intro again"
          variant="secondary"
          disabled={busy}
          onPress={showWelcomeAgain}
          accessibilityHint="Opens the welcome cards a new user sees. Your data stays as it is."
        />
      </View>
      {error !== null && (
        <ThemedText type="small" style={{ color: theme.danger }}>
          {error}
        </ThemedText>
      )}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.two,
  },
  heading: {
    fontSize: 17,
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
});
