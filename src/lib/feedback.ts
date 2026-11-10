import { formatClockTime, formatShortDate } from '@/lib/format';

/** The screens feedback can be about. */
export const FEEDBACK_SCREENS = [
  'Day',
  'To-Do',
  'Map',
  'Classes',
  'Dorm',
  'Settings',
  'Other',
] as const;
export type FeedbackScreen = (typeof FEEDBACK_SCREENS)[number];

/** One classmate's feedback, saved on this phone only. */
export type FeedbackEntry = {
  id: string;
  /** ISO time it was sent. */
  at: string;
  /** Who it's from, or "" if they left it blank. */
  name: string;
  screen: FeedbackScreen;
  liked: string;
  confusing: string;
  /** 1 to 5 stars, or null if they didn't rate. */
  rating: number | null;
};

export type FeedbackDraft = Omit<FeedbackEntry, 'id' | 'at'>;

/** Which screen a tab's route is, for prefilling "Which screen?". */
export function screenForPath(pathname: string): FeedbackScreen {
  const routes: Record<string, FeedbackScreen> = {
    '/': 'Day',
    '/index': 'Day',
    '/todo': 'To-Do',
    '/map': 'Map',
    '/classes': 'Classes',
    '/dorm': 'Dorm',
    '/settings': 'Settings',
  };
  return routes[pathname] ?? 'Other';
}

/** What's wrong with a draft before it can be sent, or null when it's fine. */
export function feedbackProblem(draft: FeedbackDraft): string | null {
  const said = draft.liked.trim() !== '' || draft.confusing.trim() !== '';
  if (!said && draft.rating === null) {
    return 'Write what you liked or what was confusing, or give a rating.';
  }
  if (
    draft.rating !== null &&
    !(Number.isInteger(draft.rating) && draft.rating >= 1 && draft.rating <= 5)
  ) {
    return 'Ratings go from 1 to 5.';
  }
  return null;
}

export function isFeedbackEntry(value: unknown): value is FeedbackEntry {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.id === 'string' &&
    typeof entry.at === 'string' &&
    typeof entry.name === 'string' &&
    FEEDBACK_SCREENS.includes(entry.screen as FeedbackScreen) &&
    typeof entry.liked === 'string' &&
    typeof entry.confusing === 'string' &&
    (entry.rating === null || typeof entry.rating === 'number')
  );
}

/** Newest first. */
export function sortFeedback(entries: FeedbackEntry[]): FeedbackEntry[] {
  return [...entries].sort((a, b) => b.at.localeCompare(a.at));
}

/** All feedback as plain text, newest first, for "Copy all". */
export function feedbackAsText(entries: FeedbackEntry[]): string {
  return sortFeedback(entries)
    .map((entry) => {
      const when = new Date(entry.at);
      const lines = [
        `${formatShortDate(when)} ${formatClockTime(when)} · ${entry.screen}${entry.name.trim() ? ` · ${entry.name.trim()}` : ''}${entry.rating === null ? '' : ` · ${entry.rating}/5`}`,
        entry.liked.trim() ? `Liked: ${entry.liked.trim()}` : null,
        entry.confusing.trim() ? `Confusing: ${entry.confusing.trim()}` : null,
      ];
      return lines.filter(Boolean).join('\n');
    })
    .join('\n\n');
}
