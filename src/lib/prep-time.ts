import { atMinutes } from '@/lib/schedule';

/** One class morning: when you said you were up, and when you said you were leaving. */
export type MorningLog = {
  /** The day, as "2026-10-26". */
  date: string;
  wakeAt?: string;
  leaveAt?: string;
  /** When the plan said to leave, saved at "I'm up", to see how early or late you left. */
  plannedLeaveAt?: string;
  /** You chose "Skip today", so the app stops asking that morning. */
  skipped?: boolean;
};

/** What the popup asks when the app opens on a class morning. */
export type MorningQuestion = 'wake' | 'leave' | null;

/** The learned time switches on after this many logged mornings. */
export const MIN_MORNINGS = 5;
/** Only the most recent mornings count, so it follows how you get ready now. */
export const RECENT_MORNINGS = 7;
/** The popup asks from this hour on a class morning until the first class starts. */
export const MORNING_START_HOUR = 4;
/** "Leaving now?" waits at least this long after "I'm up". */
export const LEAVE_QUESTION_DELAY_MS = 5 * 60_000;
/** Logs older than this many mornings are dropped. */
const KEEP_MORNINGS = 30;
/** Prep times outside this range are taps by mistake, not real mornings. */
const PREP_RANGE = { min: 5, max: 240 };
const MS_PER_MINUTE = 60_000;

/** "2026-10-26" for the local day. */
export function dayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function isMorningLog(value: unknown): value is MorningLog {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const log = value as Record<string, unknown>;
  return (
    typeof log.date === 'string' &&
    (log.wakeAt === undefined || typeof log.wakeAt === 'string') &&
    (log.leaveAt === undefined || typeof log.leaveAt === 'string') &&
    (log.plannedLeaveAt === undefined || typeof log.plannedLeaveAt === 'string') &&
    (log.skipped === undefined || typeof log.skipped === 'boolean')
  );
}

/** Minutes from "I'm up" to "Leaving now", or null if the morning isn't complete or makes no sense. */
export function prepMinutesOf(log: MorningLog): number | null {
  if (log.skipped || log.wakeAt === undefined || log.leaveAt === undefined) {
    return null;
  }
  const minutes = Math.round(
    (new Date(log.leaveAt).getTime() - new Date(log.wakeAt).getTime()) / MS_PER_MINUTE,
  );
  return minutes >= PREP_RANGE.min && minutes <= PREP_RANGE.max ? minutes : null;
}

/**
 * Your real prep time: the middle (median) of your last 7 complete mornings, so one rushed or
 * slow morning doesn't throw it off. Null until there are 5 complete mornings.
 */
export function learnedPrep(logs: MorningLog[]): { minutes: number; mornings: number } | null {
  const times = [...logs]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(prepMinutesOf)
    .filter((minutes): minutes is number => minutes !== null)
    .slice(-RECENT_MORNINGS);
  if (times.length < MIN_MORNINGS) {
    return null;
  }
  const sorted = [...times].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  return { minutes: Math.round(median), mornings: times.length };
}

/** The prep time to plan with: the learned one once there is one, else the typed one. */
export function prepTimeToUse(
  typedMinutes: number,
  logs: MorningLog[],
): { minutes: number; learnedFrom: number | null } {
  const learned = learnedPrep(logs);
  return learned === null
    ? { minutes: typedMinutes, learnedFrom: null }
    : { minutes: learned.minutes, learnedFrom: learned.mornings };
}

/** How many complete mornings until the learned time takes over (0 once it has). */
export function morningsToGo(logs: MorningLog[]): number {
  const complete = logs.filter((log) => prepMinutesOf(log) !== null).length;
  return Math.max(0, MIN_MORNINGS - complete);
}

/**
 * Which question to ask as the app opens: "Just woke up?" on a class morning until you answer,
 * then "Heading out?" from 5 minutes later. Nothing before 4 AM, once the first class has
 * started, or on a skipped morning.
 */
export function morningQuestion({
  logs,
  firstClassStartsAt,
  now,
}: {
  logs: MorningLog[];
  firstClassStartsAt: Date | null;
  now: Date;
}): MorningQuestion {
  const morningStart = atMinutes(now, MORNING_START_HOUR * 60);
  if (firstClassStartsAt === null || now < morningStart || now >= firstClassStartsAt) {
    return null;
  }
  const today = logs.find((log) => log.date === dayKey(now));
  if (today?.skipped) {
    return null;
  }
  if (today?.wakeAt === undefined) {
    return 'wake';
  }
  const awakeFor = now.getTime() - new Date(today.wakeAt).getTime();
  return today.leaveAt === undefined && awakeFor >= LEAVE_QUESTION_DELAY_MS ? 'leave' : null;
}

/** Saves when the plan says to leave this morning (worked out right after "I'm up"). */
export function notePlannedLeave(
  logs: MorningLog[],
  now: Date,
  plannedLeaveAt: Date,
): MorningLog[] {
  const date = dayKey(now);
  return logs.map((log) =>
    log.date === date ? { ...log, plannedLeaveAt: plannedLeaveAt.toISOString() } : log,
  );
}

/** Records an answer for this morning, keeping the last 30 mornings. */
export function recordMorning(
  logs: MorningLog[],
  now: Date,
  answer: 'wake' | 'leave' | 'skip',
): MorningLog[] {
  const date = dayKey(now);
  const today = logs.find((log) => log.date === date) ?? { date };
  const updated: MorningLog =
    answer === 'wake'
      ? { ...today, wakeAt: now.toISOString() }
      : answer === 'leave'
        ? { ...today, leaveAt: now.toISOString() }
        : { ...today, skipped: true };
  return [...logs.filter((log) => log.date !== date), updated]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-KEEP_MORNINGS);
}
