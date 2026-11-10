import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { CanvasTokenSettings } from '@/components/canvas-token-settings';
import { DetailsToggle } from '@/components/details-toggle';
import { Field, TextField } from '@/components/form-field';
import { GlassCard } from '@/components/glass-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { isCanvasFeedUrl } from '@/lib/canvas';
import type { PlannerSettings } from '@/lib/schedule';
import { usePlanner } from '@/state/planner-context';
import { type CanvasSync, useTodos } from '@/state/todo-context';

const ONE_MINUTE_MS = 60_000;

/** "just now", "5 min ago", or "2 hr ago". */
function ago(date: Date): string {
  const minutes = Math.floor((Date.now() - date.getTime()) / ONE_MINUTE_MS);
  if (minutes < 1) {
    return 'just now';
  }
  return minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} hr ago`;
}

function describeSync(sync: CanvasSync): string {
  switch (sync.status) {
    case 'off':
      return 'Not connected yet.';
    case 'syncing':
      return 'Syncing with Canvas…';
    case 'synced': {
      const changes = [
        sync.added > 0 && `${sync.added} new`,
        sync.updated > 0 && `${sync.updated} updated`,
      ].filter(Boolean);
      return `Synced ${ago(sync.at)} · ${sync.total} from Canvas${changes.length > 0 ? ` (${changes.join(', ')})` : ''}.`;
    }
    case 'error':
      return sync.message;
  }
}

/** Connects the To-Do list to Canvas through the private Calendar Feed link. */
export function CanvasSettings({ saved }: { saved: PlannerSettings }) {
  const theme = useTheme();
  const { updateSettings } = usePlanner();
  const { canvasSync, syncCanvas } = useTodos();
  const [link, setLink] = useState(saved.canvasFeedUrl);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const connected = saved.canvasFeedUrl !== '';
  const changed = link.trim() !== saved.canvasFeedUrl;

  const saveLink = async () => {
    if (!isCanvasFeedUrl(link)) {
      setError(
        'That doesn’t look like a Canvas Calendar Feed link. It starts with https:// and ends in .ics.',
      );
      return;
    }
    setError(null);
    setSaving(true);
    try {
      // Saving the link starts a sync on its own (see TodoProvider).
      await updateSettings({ ...saved, canvasFeedUrl: link.trim() });
    } catch {
      setError('Couldn’t save the link. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const disconnect = async () => {
    setLink('');
    await updateSettings({ ...saved, canvasFeedUrl: '' }).catch(() =>
      setError('Couldn’t remove the link. Try again.'),
    );
  };

  return (
    <GlassCard style={styles.card}>
      <ThemedText type="smallBold" style={styles.heading} accessibilityRole="header">
        Canvas
      </ThemedText>
      <Field
        label="Calendar Feed link"
        error={error ?? undefined}
        hint="Paste your Canvas Calendar Feed link. Keep it private.">
        <TextField
          value={link}
          onChangeText={(text) => {
            setLink(text);
            setError(null);
          }}
          placeholder="https://canvas.illinois.edu/feeds/calendars/user_….ics"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          textContentType="URL"
          hasError={error !== null}
          accessibilityLabel="Canvas Calendar Feed link"
        />
      </Field>
      <DetailsToggle
        label="How?"
        details="In Canvas, open Calendar, then tap Calendar Feed at the bottom right and copy the link. Keep it private: anyone with it can see your Canvas calendar."
      />

      {connected && (
        <View style={styles.status}>
          {canvasSync.status === 'syncing' && <ActivityIndicator />}
          <ThemedText
            type="small"
            themeColor="textSecondary"
            style={canvasSync.status === 'error' && { color: theme.danger }}
            accessibilityLiveRegion="polite">
            {describeSync(canvasSync)}
          </ThemedText>
        </View>
      )}

      <View style={styles.buttons}>
        {(changed || !connected) && (
          <ActionButton
            label={connected ? 'Save new link' : 'Connect Canvas'}
            onPress={saveLink}
            busy={saving}
            disabled={link.trim() === ''}
          />
        )}
        {connected && !changed && (
          <ActionButton
            label="Sync now"
            variant="secondary"
            onPress={() => syncCanvas()}
            busy={canvasSync.status === 'syncing'}
          />
        )}
        {connected && <ActionButton label="Remove link" variant="danger" onPress={disconnect} />}
      </View>
      {connected && <CanvasTokenSettings />}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.three,
  },
  heading: {
    fontSize: 17,
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
});
