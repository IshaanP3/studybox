/**
 * The exam-day card: which exam Day leads with (from 6 PM the evening before until it ends),
 * how much you've studied for it with the timer, and what to bring.
 */
import { estimateFor } from '@/lib/estimates';
import { addDays, atMinutes, startOfDay } from '@/lib/schedule';
import type { TodoItem } from '@/lib/todos';

/** What most finals need; ticked off on the day and remembered per exam. */
export const DEFAULT_EXAM_CHECKLIST = ['iCard', 'Pencils', 'Calculator', 'Water'];
/** The card shows from this hour the evening before, so there's time to pack. */
export const EVENING_BEFORE_HOUR = 18;

const ONE_HOUR_MS = 60 * 60 * 1000;

export type ExamDay = {
  todo: TodoItem;
  start: Date;
  end: Date;
  /** Minutes timed with the study timer for this exam. */
  studiedMinutes: number;
  /** About how long studying for it takes (Gemini's guess or what the app learned). */
  estimateMinutes: number;
};

/**
 * The exam Day should lead with right now: one starting by tomorrow, shown from 6 PM the evening
 * before until it ends, the soonest first. Null when there isn't one.
 */
export function examForCard(todos: TodoItem[], now: Date): ExamDay | null {
  const candidates = todos
    .filter((todo) => todo.kind === 'exam' && !todo.done && !todo.dismissed && todo.dueAt !== null)
    .map((todo) => {
      const start = new Date(todo.dueAt ?? 0);
      const end = todo.endsAt ? new Date(todo.endsAt) : new Date(start.getTime() + ONE_HOUR_MS);
      const showFrom = atMinutes(addDays(startOfDay(start), -1), EVENING_BEFORE_HOUR * 60);
      return { todo, start, end, showFrom };
    })
    .filter(({ showFrom, end }) => now >= showFrom && now < end)
    .sort((a, b) => a.start.getTime() - b.start.getTime());
  const [next] = candidates;
  if (next === undefined) {
    return null;
  }
  return {
    todo: next.todo,
    start: next.start,
    end: next.end,
    studiedMinutes: next.todo.minutesWorked ?? 0,
    estimateMinutes: estimateFor(next.todo, todos).minutes,
  };
}

/** Which checklist items are ticked for each exam, by the exam's id. */
export type ExamChecklists = Record<string, string[]>;

export function isExamChecklists(value: unknown): value is ExamChecklists {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every(
      (ticked) => Array.isArray(ticked) && ticked.every((item) => typeof item === 'string'),
    )
  );
}

/** Ticks or unticks one item for one exam. */
export function toggleChecklistItem(
  checklists: ExamChecklists,
  examId: string,
  item: string,
): ExamChecklists {
  const ticked = checklists[examId] ?? [];
  return {
    ...checklists,
    [examId]: ticked.includes(item) ? ticked.filter((t) => t !== item) : [...ticked, item],
  };
}
