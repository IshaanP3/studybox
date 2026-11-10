import { parseIcsEvents } from '@/lib/class-import';
import { parseIcsDate } from '@/lib/ics';

describe('parseIcsDate', () => {
  it('treats TZID=UTC like a "Z" time, as Canvas writes it', () => {
    const viaZone = parseIcsDate({
      name: 'DTSTART',
      params: { TZID: 'UTC' },
      value: '20261017T045900',
    });
    const viaZ = parseIcsDate({ name: 'DTSTART', params: {}, value: '20261017T045900Z' });
    expect(viaZone?.date.toISOString()).toBe('2026-10-17T04:59:00.000Z');
    expect(viaZone?.date).toEqual(viaZ?.date);
  });

  it('keeps a local zone as the clock time written, and marks date-only values all-day', () => {
    const local = parseIcsDate({
      name: 'DTSTART',
      params: { TZID: 'America/Chicago' },
      value: '20261019T090000',
    });
    expect([local?.date.getHours(), local?.allDay]).toEqual([9, false]);
    const allDay = parseIcsDate({ name: 'DTSTART', params: { VALUE: 'DATE' }, value: '20261020' });
    expect([allDay?.date.getDate(), allDay?.allDay]).toEqual([20, true]);
  });
});

describe('weekly repeat days', () => {
  it('reads days written with a leading count, like "1MO"', () => {
    const text = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'SUMMARY:Seminar',
      'DTSTART:20261005T150000',
      'DTEND:20261005T155000',
      'RRULE:FREQ=WEEKLY;BYDAY=1MO,WE',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    expect(parseIcsEvents(text, new Date(2026, 9, 1))[0].weekdays).toEqual([1, 3]);
  });
});
