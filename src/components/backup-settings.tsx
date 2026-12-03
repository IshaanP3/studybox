import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { GlassCard } from '@/components/glass-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  describeBackup,
  describeLastBackup,
  makeBackup,
  partName,
  type ReadBackup,
  readBackup,
  restoreBackup,
} from '@/lib/backup';
import { pickBackupText, shareBackupFile } from '@/lib/backup-file';
import { loadLastBackupAt, saveLastBackupAt } from '@/lib/storage';
import { useAppMode } from '@/state/app-mode-context';
import { usePlanner } from '@/state/planner-context';
import { useTodos } from '@/state/todo-context';

type Note = { text: string; isError: boolean };

/**
 * Settings → Backup: one file with your classes, to-dos, semester, grades, and the rest (never
 * the Canvas token), saved with the share sheet and restored from Files after a look at what's in
 * it. Restoring is off in sample mode, so real data and the sample never mix.
 */
export function BackupSettings() {
  const theme = useTheme();
  const isSample = useAppMode().mode === 'sample';
  const planner = usePlanner();
  const todos = useTodos();
  const [lastAt, setLastAt] = useState<Date | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const [pending, setPending] = useState<Extract<ReadBackup, { ok: true }> | null>(null);

  useEffect(() => {
    loadLastBackupAt().then(setLastAt, () => setLastAt(null));
  }, []);

  const backUp = async () => {
    setBusy(true);
    setNote(null);
    try {
      const now = new Date();
      const file = await makeBackup(now);
      if (await shareBackupFile(file)) {
        await saveLastBackupAt(now);
        setLastAt(now);
        setNote({ text: `Backed up ${describeBackup(file) || 'your settings'}.`, isError: false });
      }
    } catch (error) {
      setNote({
        text: error instanceof Error ? error.message : 'Couldn’t make the backup. Try again.',
        isError: true,
      });
    } finally {
      setBusy(false);
    }
  };

  const chooseFile = async () => {
    setNote(null);
    setPending(null);
    try {
      const text = await pickBackupText();
      if (text === null) {
        return;
      }
      const read = readBackup(text);
      if (!read.ok) {
        setNote({ text: read.problem, isError: true });
        return;
      }
      setPending(read);
    } catch {
      setNote({ text: 'Couldn’t open that file. Try picking it again.', isError: true });
    }
  };

  const restore = async () => {
    if (pending === null) {
      return;
    }
    setBusy(true);
    try {
      await restoreBackup(pending);
      planner.reload();
      todos.reload();
      setNote({
        text: 'Restored. Close and reopen StudyBox to see everything, like Dorm and Grades.',
        isError: false,
      });
      setPending(null);
    } catch (error) {
      setNote({
        text: error instanceof Error ? error.message : 'Couldn’t restore it. Try again.',
        isError: true,
      });
    } finally {
      setBusy(false);
    }
  };

  const last = lastAt === undefined ? null : describeLastBackup(lastAt, new Date());

  return (
    <GlassCard style={styles.card}>
      <ThemedText type="smallBold" style={styles.heading} accessibilityRole="header">
        Backup
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        One file with your classes, to-dos, semester, grades, and the rest, to keep in Files. It
        never includes your Canvas token.
      </ThemedText>
      {last !== null && (
        <ThemedText
          type="smallBold"
          style={{ color: last.stale ? theme.accent : theme.textSecondary }}>
          {last.text}
        </ThemedText>
      )}

      {pending === null ? (
        <View style={styles.buttons}>
          <ActionButton label="Back up now" onPress={backUp} busy={busy} />
          <ActionButton
            label="Restore…"
            variant="secondary"
            onPress={
              isSample
                ? () => setNote({ text: 'Exit sample data first, then restore.', isError: true })
                : chooseFile
            }
          />
        </View>
      ) : (
        <View style={styles.confirm}>
          <ThemedText type="smallBold">
            Backup from {new Date(pending.file.exportedAt).toLocaleDateString()}
          </ThemedText>
          <ThemedText type="small">{describeBackup(pending.file) || 'Settings only'}</ThemedText>
          {pending.skipped.length > 0 && (
            <ThemedText type="small" style={{ color: theme.danger }}>
              Skipped (damaged): {pending.skipped.map(partName).join(', ')}. The rest restores.
            </ThemedText>
          )}
          <ThemedText type="small" themeColor="textSecondary">
            Restoring replaces what&apos;s on this phone with the backup.
          </ThemedText>
          <View style={styles.buttons}>
            <ActionButton label="Restore" variant="danger" onPress={restore} busy={busy} />
            <ActionButton label="Cancel" variant="secondary" onPress={() => setPending(null)} />
          </View>
        </View>
      )}

      {note !== null && (
        <ThemedText
          type="small"
          accessibilityLiveRegion="polite"
          style={{ color: note.isError ? theme.danger : theme.success }}>
          {note.text}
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
  confirm: {
    gap: Spacing.one,
  },
});
