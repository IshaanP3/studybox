/** The two machines a load goes through. */
export type Machine = 'washer' | 'dryer';

export const MACHINE_NAMES: Record<Machine, string> = { washer: 'Washer', dryer: 'Dryer' };

/** A running (or finished, not yet cleared) cycle. */
export type LaundryTimer = { machine: Machine; startedAt: string; endsAt: string };

/** What's saved: the timers, and how long each machine's cycle usually takes. */
export type LaundryState = { timers: LaundryTimer[]; minutes: Record<Machine, number> };

export const DEFAULT_LAUNDRY: LaundryState = { timers: [], minutes: { washer: 32, dryer: 60 } };

/** Cycle lengths offered for each machine, in minutes. */
export const MINUTE_CHOICES: Record<Machine, number[]> = {
  washer: [25, 32, 45],
  dryer: [45, 60, 75],
};

/** The early heads-up comes this long before the end, for cycles longer than it. */
export const HEADS_UP_MINUTES = 5;
const MINUTE_MS = 60_000;

export function startTimer(machine: Machine, minutes: number, now: Date): LaundryTimer {
  return {
    machine,
    startedAt: now.toISOString(),
    endsAt: new Date(now.getTime() + minutes * MINUTE_MS).toISOString(),
  };
}

/** The same cycle, ending `minutes` later. */
export function addTime(timer: LaundryTimer, minutes: number): LaundryTimer {
  return {
    ...timer,
    endsAt: new Date(new Date(timer.endsAt).getTime() + minutes * MINUTE_MS).toISOString(),
  };
}

/**
 * Whole minutes left, rounded up, so "1 min left" shows until it's done. Never more than the
 * cycle itself, even when the screen's clock is a few seconds behind a timer just started.
 */
export function minutesLeft(timer: LaundryTimer, now: Date): number {
  const end = new Date(timer.endsAt).getTime();
  const cycle = Math.ceil((end - new Date(timer.startedAt).getTime()) / MINUTE_MS);
  return Math.min(cycle, Math.max(0, Math.ceil((end - now.getTime()) / MINUTE_MS)));
}

export function isDone(timer: LaundryTimer, now: Date): boolean {
  return new Date(timer.endsAt) <= now;
}

/** How far along the cycle is, from 0 to 1. */
export function progress(timer: LaundryTimer, now: Date): number {
  const start = new Date(timer.startedAt).getTime();
  const end = new Date(timer.endsAt).getTime();
  if (end <= start) {
    return 1;
  }
  return Math.min(1, Math.max(0, (now.getTime() - start) / (end - start)));
}

/** When the "done in 5 min" heads-up comes, or null for a cycle too short to need one. */
export function headsUpAt(timer: LaundryTimer): Date | null {
  const start = new Date(timer.startedAt).getTime();
  const end = new Date(timer.endsAt).getTime();
  return end - start > HEADS_UP_MINUTES * MINUTE_MS
    ? new Date(end - HEADS_UP_MINUTES * MINUTE_MS)
    : null;
}

export function isLaundryState(value: unknown): value is LaundryState {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const state = value as Record<string, unknown>;
  const minutes = state.minutes as Record<string, unknown> | undefined;
  return (
    Array.isArray(state.timers) &&
    state.timers.every(
      (timer: unknown) =>
        typeof timer === 'object' &&
        timer !== null &&
        ((timer as LaundryTimer).machine === 'washer' ||
          (timer as LaundryTimer).machine === 'dryer') &&
        typeof (timer as LaundryTimer).endsAt === 'string' &&
        typeof (timer as LaundryTimer).startedAt === 'string',
    ) &&
    typeof minutes?.washer === 'number' &&
    typeof minutes.dryer === 'number'
  );
}
