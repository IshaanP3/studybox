/** The running study timer: what it's for and when it started, saved so it survives the app closing. */
export type ActiveTimer = {
  todoId: string;
  title: string;
  /** ISO time the timer started. */
  startedAt: string;
  /** How long the planned session was, for the "time's up" nudge; null when unplanned. */
  plannedMinutes: number | null;
};

const MS_PER_MINUTE = 60_000;
/** Once you've put in the whole estimate but aren't finished, plan at least this much more. */
const MIN_REMAINING_MINUTES = 30;

export function isActiveTimer(value: unknown): value is ActiveTimer {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const timer = value as Record<string, unknown>;
  return (
    typeof timer.todoId === 'string' &&
    typeof timer.title === 'string' &&
    typeof timer.startedAt === 'string' &&
    !Number.isNaN(new Date(timer.startedAt).getTime()) &&
    (timer.plannedMinutes === null ||
      (typeof timer.plannedMinutes === 'number' && timer.plannedMinutes > 0))
  );
}

/** Whole minutes since the timer started (never negative). */
export function elapsedMinutes(timer: Pick<ActiveTimer, 'startedAt'>, now: Date): number {
  return Math.max(
    0,
    Math.round((now.getTime() - new Date(timer.startedAt).getTime()) / MS_PER_MINUTE),
  );
}

/** "4:05" under an hour, then "1:02:05". */
export function formatElapsed(timer: Pick<ActiveTimer, 'startedAt'>, now: Date): string {
  const seconds = Math.max(
    0,
    Math.floor((now.getTime() - new Date(timer.startedAt).getTime()) / 1000),
  );
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = String(seconds % 60).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${secs}` : `${minutes}:${secs}`;
}

/**
 * What's left to plan after the time already worked. If you've put in the whole estimate and
 * still aren't done, there's at least half an hour more.
 */
export function remainingMinutes(estimateMinutes: number, workedMinutes: number): number {
  if (workedMinutes <= 0) {
    return estimateMinutes;
  }
  return Math.max(MIN_REMAINING_MINUTES, estimateMinutes - workedMinutes);
}
