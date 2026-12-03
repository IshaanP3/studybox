/**
 * Settings → Backup: with no backup yet it says so (in orange, as a nudge); after one 3 days ago
 * it says "Last backup: 3 days ago"; and in sample mode Restore asks you to exit sample data
 * first. The share sheet and Files are phone-only, so they aren't reached here.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, screen } from '@testing-library/react-native';

import { BackupSettings } from '@/components/backup-settings';
import { describeLastBackup } from '@/lib/backup';
import { saveLastBackupAt, saveSampleMode, setSampleStorage } from '@/lib/storage';
import { renderWithStores } from '@/test-utils/render-with-stores';

const DAY_MS = 24 * 60 * 60 * 1000;

beforeEach(async () => {
  setSampleStorage(false);
  await AsyncStorage.clear();
});

it('says when the last backup was, and nudges after a week', () => {
  const now = new Date(2026, 11, 9, 12);
  expect(describeLastBackup(null, now)).toEqual({ text: 'No backup yet.', stale: true });
  expect(describeLastBackup(new Date(now.getTime() - 2 * 3_600_000), now).text).toBe(
    'Last backup: today',
  );
  expect(describeLastBackup(new Date(now.getTime() - DAY_MS), now).text).toBe(
    'Last backup: yesterday',
  );
  expect(describeLastBackup(new Date(now.getTime() - 3 * DAY_MS), now)).toEqual({
    text: 'Last backup: 3 days ago',
    stale: false,
  });
  expect(describeLastBackup(new Date(now.getTime() - 7 * DAY_MS), now).stale).toBe(true);
});

it('shows "No backup yet." with the two buttons when there has never been one', async () => {
  await renderWithStores(<BackupSettings />);
  expect(await screen.findByText('No backup yet.')).toBeTruthy();
  expect(screen.getByText('Back up now')).toBeTruthy();
  expect(screen.getByText('Restore…')).toBeTruthy();
});

it('shows when the last backup was', async () => {
  await saveLastBackupAt(new Date(Date.now() - 3 * DAY_MS));
  await renderWithStores(<BackupSettings />);
  expect(await screen.findByText('Last backup: 3 days ago')).toBeTruthy();
});

it('asks you to exit sample data before restoring', async () => {
  await saveSampleMode(true);
  await renderWithStores(<BackupSettings />);
  await fireEvent.press(await screen.findByText('Restore…'));
  expect(await screen.findByText('Exit sample data first, then restore.')).toBeTruthy();
});
