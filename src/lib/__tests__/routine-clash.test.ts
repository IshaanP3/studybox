import { classDayOn, type ClassMeeting, type DatedEvent } from '@/lib/schedule';

const dec = (day: number, hours: number) => new Date(2026, 11, day, hours);
const arc: ClassMeeting = {
  id: 'visit-arc',
  name: 'ARC',
  building: 'ARC',
  days: [1, 3, 5],
  startMinutes: 17 * 60,
  endMinutes: 18 * 60,
};
const lecture: ClassMeeting = {
  id: 'cs',
  name: 'CS 124',
  building: 'Siebel',
  days: [1, 3, 5],
  startMinutes: 17 * 60,
  endMinutes: 17 * 60 + 50,
};
const final: DatedEvent = {
  id: 'f',
  name: 'MATH 241 Final',
  building: 'Lincoln Hall',
  start: dec(11, 15),
  end: dec(11, 18),
};
const names = (day: Date, events: DatedEvent[]) =>
  classDayOn(day, [arc, lecture], events).classes.map((c) => c.name);

it('skips a routine that clashes with an exam, but keeps classes', () => {
  expect(names(dec(11, 0), [final])).toEqual(['MATH 241 Final', 'CS 124']);
});

it('keeps the routine when the exam is at another time or another day', () => {
  const morning: DatedEvent = { ...final, start: dec(11, 8), end: dec(11, 11) };
  expect(names(dec(11, 0), [morning])).toEqual(['MATH 241 Final', 'ARC', 'CS 124']);
  expect(names(dec(9, 0), [final])).toEqual(['ARC', 'CS 124']);
});
