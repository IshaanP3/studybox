/**
 * Which session "Study now" picks: one going on now, else one starting within 15 minutes, the
 * soonest-due first when two compete; nothing an hour away, and nothing for finished work.
 */
import { pickStudyNow } from '@/lib/study-now';
import type { TimelineItem } from '@/lib/timeline';
import type { TodoItem } from '@/lib/todos';

const at = (hours: number, minutes = 0) => new Date(2026, 11, 8, hours, minutes);
const now = at(13, 30);

function todo(id: string, dueAt: Date, done = false): TodoItem {
  return { id, title: id, dueAt: dueAt.toISOString(), done, createdAt: at(8).toISOString() };
}
function session(
  work: TodoItem,
  start: Date,
  end: Date,
  kind: 'study' | 'suggested' = 'suggested',
): TimelineItem {
  return {
    id: `${work.id}-${start.getTime()}`,
    kind,
    start,
    end,
    title: work.id,
    detail: '',
    todo: work,
  };
}

const finalExam = todo('MATH 241 Final', at(19));
const homework = todo('HW 9', new Date(2026, 11, 10, 23, 59));

it('picks a session going on now', () => {
  expect(pickStudyNow([session(finalExam, at(13), at(14))], now)?.title).toBe('MATH 241 Final');
});

it('picks a session starting within 15 minutes', () => {
  expect(pickStudyNow([session(homework, at(13, 40), at(14, 40))], now)?.title).toBe('HW 9');
});

it('picks nothing starting an hour from now, or for finished work', () => {
  expect(pickStudyNow([session(homework, at(14, 30), at(15, 30))], now)).toBeNull();
  expect(pickStudyNow([session(todo('Done', at(19), true), at(13), at(14))], now)).toBeNull();
});

it('prefers the soonest due when two sessions are on at once', () => {
  const both = [session(homework, at(13), at(14), 'study'), session(finalExam, at(13), at(15))];
  expect(pickStudyNow(both, now)?.title).toBe('MATH 241 Final');
});

it('prefers a session going on now over one about to start', () => {
  const items = [session(finalExam, at(13, 40), at(14, 40)), session(homework, at(13), at(14))];
  expect(pickStudyNow(items, now)?.title).toBe('HW 9');
});
