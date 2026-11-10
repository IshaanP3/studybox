import { formatClockTime } from '@/lib/format';
import { draftFromReading, NoteReadingSchema } from '@/lib/note-reading';

describe('draftFromReading', () => {
  it('turns a to-do with only a day into one due at 11:59 PM', () => {
    const draft = draftFromReading({
      kind: 'todo',
      title: 'Illini Hacks Registration',
      date: '2026-10-09',
      start_time: null,
      end_time: null,
      location: null,
    });
    expect(draft.kind).toBe('assignment');
    expect(draft.date?.getDate()).toBe(9);
    expect(formatClockTime(draft.date ?? new Date())).toBe('11:59 PM');
    expect(draft.end).toBeNull();
  });

  it('keeps an event in local time, with its start and end', () => {
    const draft = draftFromReading({
      kind: 'event',
      title: 'Garba Night',
      date: '2026-10-10',
      start_time: '20:00',
      end_time: '23:00',
      location: 'ARC',
    });
    expect(draft.kind).toBe('event');
    expect(formatClockTime(draft.date ?? new Date())).toBe('8:00 PM');
    expect(formatClockTime(draft.end ?? new Date())).toBe('11:00 PM');
    expect(draft.location).toBe('ARC');
  });

  it('gives an event with no end time one hour, and ignores a malformed date', () => {
    const oneHour = draftFromReading({
      kind: 'event',
      title: 'Study Group',
      date: '2026-10-09',
      start_time: '19:00',
      end_time: null,
      location: null,
    });
    expect(formatClockTime(oneHour.end ?? new Date())).toBe('8:00 PM');
    const malformed = draftFromReading({
      kind: 'event',
      title: 'Party',
      date: 'next friday',
      start_time: '21:00',
      end_time: null,
      location: null,
    });
    expect(malformed.date).toBeNull();
  });
});

describe('NoteReadingSchema', () => {
  it('rejects answers missing a field', () => {
    expect(NoteReadingSchema.safeParse({ kind: 'todo', title: 'MP3' }).success).toBe(false);
  });
});
