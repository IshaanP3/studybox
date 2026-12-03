/**
 * Which exam the exam-day card leads with: from 6 PM the evening before until it ends, the
 * soonest first (two exams in one day), whether or not it has a building, and none at all on
 * a day without an exam. Study time counts only what the timer recorded.
 */
import { examForCard, isExamChecklists, toggleChecklistItem } from '@/lib/exam-day';
import type { TodoItem } from '@/lib/todos';

const dec = (day: number, hours: number, minutes = 0) => new Date(2026, 11, day, hours, minutes);

function exam(id: string, start: Date, hours: number, extra: Partial<TodoItem> = {}): TodoItem {
  return {
    id,
    title: `${id} Final`,
    dueAt: start.toISOString(),
    endsAt: new Date(start.getTime() + hours * 3_600_000).toISOString(),
    done: false,
    createdAt: dec(1, 9).toISOString(),
    kind: 'exam',
    location: 'Lincoln Hall',
    guessMinutes: 600,
    ...extra,
  };
}
const math = exam('MATH 241', dec(11, 8), 3, { minutesWorked: 390 });
const phys = exam('PHYS 211', dec(11, 13, 30), 3);

it('shows from 6 PM the evening before until the exam ends', () => {
  expect(examForCard([math], dec(10, 17, 59))).toBeNull();
  expect(examForCard([math], dec(10, 18))?.todo.id).toBe('MATH 241');
  expect(examForCard([math], dec(11, 10, 59))?.todo.id).toBe('MATH 241');
  expect(examForCard([math], dec(11, 11))).toBeNull();
});

it('leads with the soonest of two exams in one day, then the next once the first ends', () => {
  expect(examForCard([phys, math], dec(11, 7))?.todo.id).toBe('MATH 241');
  expect(examForCard([phys, math], dec(11, 11, 30))?.todo.id).toBe('PHYS 211');
});

it('counts only timed study, against the estimate', () => {
  const card = examForCard([math], dec(11, 7));
  expect(card?.studiedMinutes).toBe(390);
  expect(card?.estimateMinutes).toBe(600);
  expect(examForCard([phys], dec(11, 9))?.studiedMinutes).toBe(0);
});

it('still shows an exam with no building, and nothing on a day without an exam', () => {
  const noBuilding = { ...math, location: '' };
  expect(examForCard([noBuilding], dec(11, 7))?.todo.location).toBe('');
  expect(examForCard([math], dec(5, 12))).toBeNull();
  expect(examForCard([{ ...math, done: true }], dec(11, 7))).toBeNull();
});

it('ticks and unticks one item for one exam, and checks what was saved', () => {
  const once = toggleChecklistItem({}, 'MATH 241', 'iCard');
  expect(once).toEqual({ 'MATH 241': ['iCard'] });
  expect(toggleChecklistItem(once, 'MATH 241', 'iCard')).toEqual({ 'MATH 241': [] });
  expect(isExamChecklists(once)).toBe(true);
  expect(isExamChecklists({ 'MATH 241': [3] })).toBe(false);
  expect(isExamChecklists(['iCard'])).toBe(false);
});
