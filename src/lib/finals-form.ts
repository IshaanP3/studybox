/**
 * The "Add finals" form: one row per course. A row needs a course and a day and start time;
 * the building can wait ("Where is it?"), but the exam gets no trip until it has one.
 */
import { defaultExamMinutes } from '@/lib/class-import';
import type { NewTodo } from '@/state/todo-context';

export type FinalRow = {
  course: string;
  /** The day and start time picked in the row, or null before one is picked. */
  start: Date | null;
  /** Null means the usual 3 hours. */
  end: Date | null;
  building: string;
};

export type FinalRowErrors = Partial<Record<'course' | 'start' | 'end', string>>;

export function validateFinalRow(row: FinalRow): FinalRowErrors {
  const errors: FinalRowErrors = {};
  if (row.course.trim() === '') {
    errors.course = 'Which course? Like "CS 124".';
  }
  if (row.start === null) {
    errors.start = 'Pick the day and start time from your final exam schedule.';
  }
  if (row.start !== null && row.end !== null && row.end <= row.start) {
    errors.end = 'It has to end after it starts.';
  }
  return errors;
}

/** The To-Do item a finished row becomes: "CS 124 Final", an exam, 3 hours unless an end is set. */
export function finalRowToTodo(row: FinalRow): NewTodo {
  if (row.start === null) {
    throw new Error('finalRowToTodo needs a row that passed validateFinalRow');
  }
  const title = `${row.course.trim()} Final`;
  const end = row.end ?? new Date(row.start.getTime() + defaultExamMinutes(title) * 60 * 1000);
  return { title, dueAt: row.start, kind: 'exam', location: row.building.trim(), endsAt: end };
}
