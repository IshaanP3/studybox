import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { DetailsToggle } from '@/components/details-toggle';
import { Field, TextField } from '@/components/form-field';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { looksLikeCanvasToken } from '@/lib/canvas-api';
import { useAppMode } from '@/state/app-mode-context';
import { type CanvasSync, useTodos } from '@/state/todo-context';

/** What the last sync learned about your submissions, or "" if nothing to say yet. */
function describeSubmissions(sync: CanvasSync): { text: string; isError: boolean } {
  if (sync.status !== 'synced') {
    return { text: '', isError: false };
  }
  const check = sync.submissions;
  switch (check.status) {
    case 'off':
      return { text: '', isError: false };
    case 'error':
      return { text: check.message, isError: true };
    case 'checked':
      return {
        text: `Checking submissions for ${check.tracked} assignments${
          check.newlyChecked > 0 ? ` · ${check.newlyChecked} checked off just now` : ''
        }.`,
        isError: false,
      };
  }
}

/**
 * The optional Canvas access token, which lets the app see what you've turned in. It's typed
 * here once and kept in the iPhone Keychain.
 */
export function CanvasTokenSettings() {
  const theme = useTheme();
  const { hasCanvasToken, setCanvasToken, canvasSync } = useTodos();
  const [token, setToken] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const isSample = useAppMode().mode === 'sample';

  if (isSample) {
    // The token belongs to whoever owns this phone, so sample mode can't see or remove it.
    return (
      <ThemedText type="small" themeColor="textSecondary">
        Checking submissions is off with sample data.
      </ThemedText>
    );
  }
  if (hasCanvasToken === null) {
    return null;
  }

  const save = async (value: string | null) => {
    if (value !== null && !looksLikeCanvasToken(value)) {
      setError(
        'That doesn’t look like a Canvas access token. Copy the whole token, with no spaces.',
      );
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await setCanvasToken(value);
      setToken('');
    } catch {
      setError('Couldn’t save the token on this phone. Try again.');
    } finally {
      setSaving(false);
    }
  };

  if (hasCanvasToken) {
    const status = describeSubmissions(canvasSync);
    return (
      <View style={styles.section}>
        <ThemedText type="smallBold">Submissions</ThemedText>
        <ThemedText
          type="small"
          themeColor={status.isError ? undefined : 'textSecondary'}
          style={status.isError && { color: theme.danger }}
          accessibilityLiveRegion="polite">
          {status.text === ''
            ? 'Access token saved. Work you turn in is checked off on the next sync.'
            : status.text}
        </ThemedText>
        <View style={styles.buttons}>
          <ActionButton
            label="Remove token"
            variant="danger"
            busy={saving}
            onPress={() => save(null)}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.section}>
      <Field
        label="Access token (optional)"
        error={error ?? undefined}
        hint="Checks off work you turn in and flags missing work.">
        <TextField
          value={token}
          onChangeText={(text) => {
            setToken(text);
            setError(null);
          }}
          placeholder="1234~…"
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          // Not "password", so iOS doesn't offer to save it in Passwords.
          textContentType="none"
          hasError={error !== null}
          accessibilityLabel="Canvas access token"
        />
      </Field>
      <DetailsToggle
        label="How?"
        details="In Canvas, open Account → Settings, then + New Access Token under Approved Integrations. Keep it private: it's stored encrypted on this phone."
      />
      <View style={styles.buttons}>
        <ActionButton
          label="Save token"
          busy={saving}
          disabled={token.trim() === ''}
          onPress={() => save(token)}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.two,
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
});
