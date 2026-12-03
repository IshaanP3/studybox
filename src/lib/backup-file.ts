/**
 * Getting a backup file in and out on the iPhone: saved with the share sheet (Save to Files,
 * AirDrop, Mail), and picked again from Files. The browser copy uses backup-file.web.ts.
 */
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { Share } from 'react-native';

import type { BackupFile } from '@/lib/backup';

/** The file's name, like "StudyBox backup 2026-12-09.json". */
export function backupFileName(file: BackupFile): string {
  return `StudyBox backup ${file.exportedAt.slice(0, 10)}.json`;
}

/** Opens the share sheet with the backup; true when it was saved or sent, false if cancelled. */
export async function shareBackupFile(file: BackupFile): Promise<boolean> {
  const saved = new File(Paths.cache, backupFileName(file));
  saved.create({ overwrite: true });
  saved.write(JSON.stringify(file));
  const result = await Share.share({ url: saved.uri });
  return result.action === Share.sharedAction;
}

/** Asks for a backup file in Files and reads it. Null if cancelled. */
export async function pickBackupText(): Promise<string | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: 'application/json',
    copyToCacheDirectory: true,
  });
  if (result.canceled) {
    return null;
  }
  return new File(result.assets[0].uri).text();
}
