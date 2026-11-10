import { formatClockTime } from '@/lib/format';
import { parseQuickAdd, parseQuickAddMany, validateQuickAdd } from '@/lib/quick-add';

// Thursday, October 8, 2026, 9 PM.
const now = new Date(2026, 9, 8, 21, 0);

describe('parseQuickAdd', () => {
  it('turns "due" sentences into assignments with a due date', () => {
    const draft = parseQuickAdd('I have MP3 due Friday at 11:59 pm', now);
    expect(draft.kind).toBe('assignment');
    expect(draft.title).toBe('MP3');
    expect(draft.date?.getDate()).toBe(9);
    expect(formatClockTime(draft.date ?? now)).toBe('11:59 PM');
  });

  it('gives an assignment with only a day the usual 11:59 PM deadline', () => {
    const draft = parseQuickAdd('essay due tomorrow', now);
    expect(draft.kind).toBe('assignment');
    expect(draft.title).toBe('Essay');
    expect(formatClockTime(draft.date ?? now)).toBe('11:59 PM');
  });

  it('turns a time and place into an event, reading "2 to 4" as the afternoon', () => {
    const draft = parseQuickAdd('CS 124 lab Thursday 2 to 4 at Siebel', now);
    expect(draft.kind).toBe('event');
    expect(draft.title).toBe('CS 124 lab');
    expect(draft.location).toBe('Siebel');
    expect(formatClockTime(draft.date ?? now)).toBe('2:00 PM');
    expect(formatClockTime(draft.end ?? now)).toBe('4:00 PM');
  });

  it('keeps "night" in an event name instead of reading it as a time', () => {
    const draft = parseQuickAdd('free garba night saturday 8pm at ARC', now);
    expect(draft.kind).toBe('event');
    expect(draft.title).toBe('Free garba night');
    expect(draft.location).toBe('ARC');
    expect(draft.date?.getDay()).toBe(6);
    expect(formatClockTime(draft.date ?? now)).toBe('8:00 PM');
    expect(formatClockTime(draft.end ?? now)).toBe('9:00 PM');
  });

  it('treats a plain task with no date as a to-do', () => {
    const draft = parseQuickAdd('read chapter 5', now);
    expect(draft).toEqual({
      kind: 'assignment',
      title: 'Read chapter 5',
      date: null,
      hasTime: false,
      end: null,
      location: '',
    });
  });
});

describe('validateQuickAdd', () => {
  it('needs a title, and an event needs a start before its end', () => {
    const event = parseQuickAdd('CS 124 lab Thursday 2 to 4 at Siebel', now);
    expect(validateQuickAdd(event)).toEqual({});
    expect(Object.keys(validateQuickAdd({ ...event, title: ' ' }))).toEqual(['title']);
    expect(Object.keys(validateQuickAdd({ ...event, end: event.date }))).toEqual(['time']);
    expect(validateQuickAdd(parseQuickAdd('read chapter 5', now))).toEqual({});
  });
});

describe('parseQuickAddMany', () => {
  it('splits a note into one item per line, semicolon, or "also"', () => {
    const drafts = parseQuickAddMany(
      'MP3 due Friday at 11:59 pm; CS 124 lab Thursday 2 to 4 at Siebel also read chapter 5',
      now,
    );
    expect(drafts.map((draft) => [draft.kind, draft.title])).toEqual([
      ['assignment', 'MP3'],
      ['event', 'CS 124 lab'],
      ['assignment', 'Read chapter 5'],
    ]);
  });

  it('keeps "and" inside a title', () => {
    expect(parseQuickAddMany('Research and Writing essay due Monday', now)).toHaveLength(1);
  });
});
