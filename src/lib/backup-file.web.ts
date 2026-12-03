// Web only, for checking screens in a browser: the iPhone uses backup-file.ts (the share sheet
// and Files). Here a backup downloads as a file, and restoring picks one with the browser.
import type { BackupFile } from '@/lib/backup';

export function backupFileName(file: BackupFile): string {
  return `StudyBox backup ${file.exportedAt.slice(0, 10)}.json`;
}

/** Downloads the backup; always counts as saved, since browsers don't say if it was kept. */
export async function shareBackupFile(file: BackupFile): Promise<boolean> {
  const url = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = backupFileName(file);
  link.click();
  URL.revokeObjectURL(url);
  return true;
}

/** Asks for a backup file and reads it. Null if nothing was picked. */
export function pickBackupText(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = () => {
      const picked = input.files?.[0];
      if (picked === undefined) {
        resolve(null);
        return;
      }
      picked.text().then(resolve, () => resolve(null));
    };
    input.click();
  });
}
