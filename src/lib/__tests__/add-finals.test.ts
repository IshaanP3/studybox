/**
 * Adding finals quickly: the + card reads a typed final as an exam with its day, time, length,
 * and building; titles like "Final project presentation" stay what they are; the Add finals form
 * refuses half-filled rows; and an exam with no building gets no trip.
 */
import { mergeCanvasItems, type CanvasItem } from '@/lib/canvas';
import { looksLikeExam } from '@/lib/class-import';
import { finalRowToTodo, validateFinalRow } from '@/lib/finals-form';
import { parseQuickAdd, validateQuickAdd } from '@/lib/quick-add';
import { draftFromReading } from '@/lib/note-reading';
import { examEvents, type TodoItem } from '@/lib/todos';

const now = new Date(2026, 10, 24, 21, 0); // Tue Nov 24, 9 PM
const known = ['Foellinger Auditorium', 'Siebel Center', 'Lincoln Hall'];

it('reads "CS 124 final Dec 14 7 PM Foellinger" as a 3-hour exam at Foellinger Auditorium', () => {
  const draft = parseQuickAdd('CS 124 final Dec 14 7 PM Foellinger', now, known);
  expect(draft.kind).toBe('exam');
  expect(draft.title).toBe('CS 124 final');
  expect(draft.date).toEqual(new Date(2026, 11, 14, 19, 0));
  expect(draft.end).toEqual(new Date(2026, 11, 14, 22, 0));
  expect(draft.location).toBe('Foellinger Auditorium');
  expect(validateQuickAdd(draft)).toEqual({});
});

it('reads "12/14 7pm" and "Dec 14 at 7:30 PM"', () => {
  const short = parseQuickAdd('MATH 241 final 12/14 7pm', now, known);
  expect(short.date).toEqual(new Date(2026, 11, 14, 19, 0));
  const spelled = parseQuickAdd('PHYS 211 final Dec 14 at 7:30 PM in Lincoln Hall', now, known);
  expect(spelled.date).toEqual(new Date(2026, 11, 14, 19, 30));
  expect(spelled.location).toBe('Lincoln Hall');
});

it('gives a midterm 2 hours and a quiz 1 hour', () => {
  const midterm = parseQuickAdd('STAT 200 midterm Dec 3 7 PM', now);
  expect(midterm.end!.getTime() - midterm.date!.getTime()).toBe(2 * 60 * 60 * 1000);
  const quiz = parseQuickAdd('CHEM 102 quiz Dec 2 10 AM', now);
  expect(quiz.end!.getTime() - quiz.date!.getTime()).toBe(60 * 60 * 1000);
});

it('asks for a start time, and an exam with no building gets no trip', () => {
  expect(validateQuickAdd(parseQuickAdd('CS 124 final Dec 14', now)).time).toBeDefined();
  const noBuilding = parseQuickAdd('CS 124 final Dec 14 7 PM', now, known);
  expect(noBuilding.location).toBe('');
  const todo: TodoItem = {
    id: 'f',
    title: noBuilding.title,
    dueAt: noBuilding.date!.toISOString(),
    done: false,
    createdAt: now.toISOString(),
    kind: 'exam',
    location: '',
    endsAt: noBuilding.end!.toISOString(),
  };
  expect(examEvents([todo])).toEqual([]);
  expect(examEvents([{ ...todo, location: 'Foellinger Auditorium' }])).toHaveLength(1);
});

it('keeps presentations, review sessions, and essays out of exams', () => {
  expect(looksLikeExam('Final project presentation')).toBe(false);
  expect(looksLikeExam('Exam review session')).toBe(false);
  expect(looksLikeExam('Final essay due')).toBe(false);
  expect(looksLikeExam('CS 124 MT 1')).toBe(true);
  expect(parseQuickAdd('Final project presentation Dec 8 2 PM at Siebel', now).kind).toBe(
    'assignment',
  );
  expect(parseQuickAdd('Exam review session Dec 12 4 PM at Lincoln Hall', now).kind).toBe('event');
  expect(parseQuickAdd('Final essay due Dec 15', now).kind).toBe('assignment');
});

it("doesn't make a Canvas presentation into an exam", () => {
  const item = (title: string, uid: string): CanvasItem => ({
    uid,
    kind: 'event',
    title,
    course: 'CS 124',
    date: new Date(2026, 11, 8, 14),
    endsAt: new Date(2026, 11, 8, 15),
    location: 'Siebel Center',
    url: '',
  });
  const result = mergeCanvasItems(
    [],
    [item('Final project presentation', 'event-1'), item('CS 124 Final Exam', 'event-2')],
    () => 'id',
    now.toISOString(),
  );
  expect(result.todos.map((t) => t.title)).toEqual(['CS 124 Final Exam']);
  expect(result.todos[0].kind).toBe('exam');
});

it('refuses an Add finals row with no course or no time, and makes a 3-hour final', () => {
  const start = new Date(2026, 11, 15, 8, 0);
  expect(validateFinalRow({ course: '', start, end: null, building: '' }).course).toBeDefined();
  expect(
    validateFinalRow({ course: 'CS 124', start: null, end: null, building: '' }).start,
  ).toBeDefined();
  const row = { course: ' CS 124 ', start, end: null, building: 'Foellinger Auditorium' };
  expect(validateFinalRow(row)).toEqual({});
  expect(finalRowToTodo(row)).toEqual({
    title: 'CS 124 Final',
    dueAt: start,
    kind: 'exam',
    location: 'Foellinger Auditorium',
    endsAt: new Date(2026, 11, 15, 11, 0),
  });
});

it('turns a final Gemini read as an "event" into a 3-hour exam, but not a review session', () => {
  const read = (title: string) =>
    draftFromReading({
      kind: 'event',
      title,
      date: '2026-12-14',
      start_time: '19:00',
      end_time: null,
      location: 'Foellinger Auditorium',
    });
  const final = read('CS 124 Final');
  expect(final.kind).toBe('exam');
  expect(final.end).toEqual(new Date(2026, 11, 14, 22, 0));
  expect(read('CS 124 Final Review Session').kind).toBe('event');
});
