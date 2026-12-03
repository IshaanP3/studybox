/**
 * "Study now" on Day: the study session to start right now, from the timeline's sessions (added
 * to Calendar or suggested). One going on now comes first, else one starting within 15 minutes;
 * when two compete, the one whose work is due soonest.
 */
import type { TimelineItem } from '@/lib/timeline';

/** A session starting this soon counts as "now", so there's time to sit down and start. */
export const STARTS_SOON_MINUTES = 15;

export function pickStudyNow(items: TimelineItem[], now: Date): TimelineItem | null {
  const soon = new Date(now.getTime() + STARTS_SOON_MINUTES * 60_000);
  const sessions = items.filter(
    (item) =>
      (item.kind === 'study' || item.kind === 'suggested') &&
      item.end !== null &&
      item.todo !== undefined &&
      !item.todo.done &&
      item.end > now &&
      item.start <= soon,
  );
  const dueAt = (item: TimelineItem) => item.todo?.dueAt ?? '';
  const ongoing = sessions.filter((item) => item.start <= now);
  const pool = ongoing.length > 0 ? ongoing : sessions;
  return (
    [...pool].sort(
      (a, b) => dueAt(a).localeCompare(dueAt(b)) || a.start.getTime() - b.start.getTime(),
    )[0] ?? null
  );
}
