/**
 * A backup of everything StudyBox has learned and stored on this phone, as one JSON file, so a
 * reinstall of Expo Go doesn't erase it. Never includes the Canvas token (it lives in the iPhone
 * Keychain), the sample-data copy, a running study timer, or whether you've seen the intro.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { isDiningDollars } from '@/lib/dining-dollars';
import { isExamChecklists } from '@/lib/exam-day';
import { isFeedbackEntry } from '@/lib/feedback';
import { isCourseGrade } from '@/lib/grades';
import { isHallInfo } from '@/lib/hall-info';
import { isLaundryState } from '@/lib/laundry';
import { isSavedPlace } from '@/lib/places';
import { isMorningLog } from '@/lib/prep-time';
import { isSemester } from '@/lib/semester';
import { isClassMeeting, isSampleStorage } from '@/lib/storage';
import { isTodoItem } from '@/lib/todos';

export const BACKUP_VERSION = 1;

const isObject = (value: unknown) =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const listOf = (check: (item: unknown) => boolean) => (value: unknown) =>
  Array.isArray(value) && value.every(check);

/** What goes in a backup: your real data's keys (never the `sample/` copies), each with its check. */
const PARTS: { key: string; name: string; check: (value: unknown) => boolean; count?: string }[] = [
  { key: 'planner/classes/v1', name: 'classes', check: listOf(isClassMeeting), count: 'class' },
  { key: 'planner/settings/v1', name: 'settings', check: isObject },
  { key: 'planner/places/v1', name: 'saved places', check: listOf(isSavedPlace), count: 'place' },
  { key: 'planner/todos/v1', name: 'to-dos', check: listOf(isTodoItem), count: 'to-do' },
  { key: 'planner/mornings/v1', name: 'mornings', check: listOf(isMorningLog), count: 'morning' },
  { key: 'planner/semester/v1', name: 'semester dates', check: isSemester },
  { key: 'planner/grades/v1', name: 'grades', check: listOf(isCourseGrade), count: 'course' },
  { key: 'planner/exam-checklist/v1', name: 'exam checklists', check: isExamChecklists },
  {
    key: 'app/feedback/v1',
    name: 'feedback',
    check: listOf(isFeedbackEntry),
    count: 'feedback entry',
  },
  {
    key: 'dorm/favorite-dishes/v1',
    name: 'favorite foods',
    check: listOf((d) => typeof d === 'string'),
    count: 'favorite food',
  },
  { key: 'dorm/dining-dollars/v1', name: 'Dining Dollars', check: isDiningDollars },
  { key: 'dorm/laundry/v1', name: 'laundry', check: isLaundryState },
  { key: 'dorm/hall-info/v1', name: 'hall info', check: isHallInfo },
];

export type BackupFile = {
  app: 'StudyBox';
  version: number;
  exportedAt: string;
  data: Record<string, unknown>;
};

/** Reads your real data (not the sample copy) into a backup. */
export async function makeBackup(now: Date): Promise<BackupFile> {
  const data: Record<string, unknown> = {};
  for (const part of PARTS) {
    const json = await AsyncStorage.getItem(part.key);
    if (json !== null) {
      data[part.key] = JSON.parse(json);
    }
  }
  return { app: 'StudyBox', version: BACKUP_VERSION, exportedAt: now.toISOString(), data };
}

/** "4 classes, 7 to-dos, 9 mornings, Dining Dollars", for the backup and restore screens. */
export function describeBackup(file: BackupFile): string {
  // Empty lists are left out, so it never says "0 mornings".
  return PARTS.filter(
    (part) =>
      part.key in file.data &&
      part.key !== 'planner/settings/v1' &&
      !(Array.isArray(file.data[part.key]) && (file.data[part.key] as unknown[]).length === 0),
  )
    .map((part) => {
      const value = file.data[part.key];
      if (part.count === undefined || !Array.isArray(value)) {
        return part.name;
      }
      const plural = part.count.endsWith('y')
        ? `${part.count.slice(0, -1)}ies`
        : part.count.endsWith('s')
          ? `${part.count}es`
          : `${part.count}s`;
      return `${value.length} ${value.length === 1 ? part.count : plural}`;
    })
    .join(', ');
}

export type ReadBackup =
  | { ok: false; problem: string }
  | { ok: true; file: BackupFile; good: string[]; skipped: string[] };

/** Checks a backup file before anything is replaced: whose it is, its version, and every part. */
export function readBackup(text: string): ReadBackup {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, problem: "This file isn't a StudyBox backup." };
  }
  if (!isObject(parsed) || (parsed as { app?: unknown }).app !== 'StudyBox') {
    return { ok: false, problem: "This file isn't a StudyBox backup." };
  }
  const file = parsed as BackupFile;
  if (typeof file.version !== 'number' || file.version > BACKUP_VERSION) {
    return {
      ok: false,
      problem: 'This backup was made by a newer StudyBox. Update the app first.',
    };
  }
  const data = isObject(file.data) ? file.data : {};
  const good: string[] = [];
  const skipped: string[] = [];
  for (const part of PARTS) {
    if (!(part.key in data)) continue;
    (part.check(data[part.key]) ? good : skipped).push(part.key);
  }
  return { ok: true, file: { ...file, data }, good, skipped };
}

/** The name of a part, for "Skipped: to-dos". */
export const partName = (key: string) => PARTS.find((part) => part.key === key)?.name ?? key;

/** Replaces your real data with the backup's good parts. Never in sample mode. */
export async function restoreBackup(read: Extract<ReadBackup, { ok: true }>): Promise<void> {
  if (isSampleStorage()) {
    throw new Error('Exit sample data first, then restore.');
  }
  for (const key of read.good) {
    await AsyncStorage.setItem(key, JSON.stringify(read.file.data[key]));
  }
}

/** After this many days, the last-backup line turns orange as a nudge. */
export const BACKUP_STALE_DAYS = 7;

/** "Last backup: 3 days ago", and whether it's time for a new one. */
export function describeLastBackup(
  lastAt: Date | null,
  now: Date,
): { text: string; stale: boolean } {
  if (lastAt === null) {
    return { text: 'No backup yet.', stale: true };
  }
  const days = Math.floor((now.getTime() - lastAt.getTime()) / (24 * 60 * 60 * 1000));
  const ago = days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
  return { text: `Last backup: ${ago}`, stale: days >= BACKUP_STALE_DAYS };
}
