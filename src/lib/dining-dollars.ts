import { addDays, startOfDay } from '@/lib/schedule';

/** One Dining Dollars purchase, in cents. */
export type Purchase = { id: string; at: string; cents: number; place: string };

/** Your balance when you last set it, the semester's last day, and what you've spent since. */
export type DiningDollars = {
  /** The balance you entered, in cents, before any purchase below. */
  startCents: number;
  /** "2026-12-17": the last day Dining Dollars are spent on. */
  semesterEnd: string;
  purchases: Purchase[];
};

/** Fall 2026 finals end Thursday, Dec 17, by the Senate's revised academic calendar. */
const FALL_2026_LAST_DAY = new Date(2026, 11, 17);
/** Without a known semester end, a guess this far ahead to start the picker on. */
const FALLBACK_WEEKS = 8;
const MAX_BALANCE_CENTS = 5_000_00;
const DAY_MS = 24 * 60 * 60_000;

/** Where the semester-end picker starts. */
export function defaultSemesterEnd(now: Date): Date {
  return FALL_2026_LAST_DAY > now
    ? FALL_2026_LAST_DAY
    : addDays(startOfDay(now), FALLBACK_WEEKS * 7);
}

/** "212.40" or "$212.40" typed in, as cents, or null if it isn't a money amount. */
export function parseCents(text: string): number | null {
  const match = /^\$?\s*(\d{1,6})(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (match === null) {
    return null;
  }
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

/** "$212.40" */
export function formatDollars(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

/** "$30" */
export function formatWholeDollars(cents: number): string {
  return `$${Math.round(cents / 100)}`;
}

/** What's wrong with the balance typed in, or null when it's fine. */
export function balanceProblem(text: string): string | null {
  if (text.trim() === '') {
    return 'Enter your balance.';
  }
  const cents = parseCents(text);
  if (cents === null) {
    return 'Enter an amount like 212.40.';
  }
  return cents > MAX_BALANCE_CENTS ? 'That is more than $5,000. Check the amount.' : null;
}

/** What's wrong with the semester's last day, or null when it's after today. */
export function semesterEndProblem(end: Date, now: Date): string | null {
  return startOfDay(end) <= startOfDay(now) ? 'Pick a day after today.' : null;
}

/** What's wrong with a purchase typed in, or null when it's fine. */
export function purchaseProblem(text: string, leftCents: number): string | null {
  const cents = parseCents(text);
  if (text.trim() === '') {
    return 'Enter how much you spent.';
  }
  if (cents === null || cents === 0) {
    return 'Enter an amount over $0, like 6.50.';
  }
  return cents > leftCents ? `That's more than the ${formatDollars(leftCents)} left.` : null;
}

export type DollarsSummary = {
  leftCents: number;
  /** Whole and part weeks from today through the semester's last day. */
  weeksLeft: number;
  /** The balance spread evenly over the weeks left. */
  weeklyPaceCents: number;
  /** Spent in the last 7 days. */
  spentThisWeekCents: number;
  overPace: boolean;
  semesterOver: boolean;
};

/** The balance now, how much a week that leaves, and whether this week ran over it. */
export function summarize(dollars: DiningDollars, now: Date): DollarsSummary {
  const spent = dollars.purchases.reduce((total, purchase) => total + purchase.cents, 0);
  const leftCents = Math.max(0, dollars.startCents - spent);
  const end = addDays(startOfDay(new Date(`${dollars.semesterEnd}T00:00:00`)), 1);
  // Whole calendar days: rounding absorbs the 23- and 25-hour days when clocks change.
  const daysLeft = Math.round((end.getTime() - startOfDay(now).getTime()) / DAY_MS);
  const semesterOver = daysLeft <= 0;
  const weeksLeft = semesterOver ? 0 : daysLeft / 7;
  const weekAgo = now.getTime() - 7 * DAY_MS;
  const spentThisWeekCents = dollars.purchases
    .filter((purchase) => new Date(purchase.at).getTime() > weekAgo)
    .reduce((total, purchase) => total + purchase.cents, 0);
  // The pace for this week counts what's already been spent in it.
  const weeklyPaceCents = semesterOver
    ? 0
    : Math.round((leftCents + spentThisWeekCents) / Math.max(1, weeksLeft));
  return {
    leftCents,
    weeksLeft,
    weeklyPaceCents,
    spentThisWeekCents,
    overPace: !semesterOver && spentThisWeekCents > weeklyPaceCents,
    semesterOver,
  };
}

export function isDiningDollars(value: unknown): value is DiningDollars {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const dollars = value as Record<string, unknown>;
  return (
    typeof dollars.startCents === 'number' &&
    typeof dollars.semesterEnd === 'string' &&
    Array.isArray(dollars.purchases) &&
    dollars.purchases.every(
      (purchase: unknown) =>
        typeof purchase === 'object' &&
        purchase !== null &&
        typeof (purchase as Purchase).cents === 'number' &&
        typeof (purchase as Purchase).at === 'string',
    )
  );
}
