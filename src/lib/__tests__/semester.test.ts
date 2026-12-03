/**
 * Semester dates: no classes on Fall Break or after the last class day, exams and saved-place
 * routines still happen, one class can be cancelled for one date, and with no semester at all
 * everything meets every week, as before.
 */
import { classBusyTimes } from '@/lib/homework-plan';
import {
  chooseTrip,
  classDayOn,
  type ClassMeeting,
  type DatedEvent,
  findNextClassDay,
} from '@/lib/schedule';
import {
  dateFromKey,
  FALL_2026,
  isRegistrarCalendar,
  isSemester,
  type Semester,
  semesterProblem,
  withCancelled,
  withoutCancelled,
} from '@/lib/semester';
import { SAMPLE_SEMESTER } from '@/lib/storage';

const at = (month: number, day: number, hours = 0, minutes = 0) =>
  new Date(2026, month - 1, day, hours, minutes);
const cs124: ClassMeeting = {
  id: 'cs',
  name: 'CS 124 Lecture',
  building: 'Siebel Center',
  days: [1, 3, 5],
  startMinutes: 600,
  endMinutes: 650,
};
const math: ClassMeeting = {
  id: 'math',
  name: 'MATH 241',
  building: 'Altgeld Hall',
  days: [1, 2, 3, 4, 5],
  startMinutes: 780,
  endMinutes: 830,
};
const arc: ClassMeeting = {
  id: 'visit-arc',
  name: 'ARC',
  building: 'ARC',
  days: [2, 4],
  startMinutes: 1020,
  endMinutes: 1080,
};
const classes = [cs124, math, arc];
const names = (day: Date, semester?: Semester, events: DatedEvent[] = []) =>
  classDayOn(day, classes, events, semester).classes.map((c) => c.name);

it('has no classes on Fall Break, and finds Monday as the next class day', () => {
  expect(names(at(11, 24), FALL_2026)).toEqual(['ARC']); // Tuesday of break: only the gym routine
  const trip = chooseTrip(
    classes.filter((c) => c !== arc),
    at(11, 24, 19, 30),
    [],
    FALL_2026,
  );
  expect(trip.kind).toBe('morning');
  expect(trip.kind !== 'none' && trip.classDay.date).toEqual(at(11, 30));
});

it('looks past a break longer than a week (from the first Saturday of Fall Break)', () => {
  expect(findNextClassDay([cs124, math], at(11, 21, 9), [], FALL_2026)?.date).toEqual(at(11, 30));
});

it('still has exams on a day off', () => {
  const exam: DatedEvent = {
    id: 'mt',
    name: 'PHYS 211 Exam',
    building: 'Loomis',
    start: at(11, 25, 19),
    end: at(11, 25, 21),
  };
  expect(names(at(11, 25), FALL_2026, [exam])).toEqual(['PHYS 211 Exam']);
});

it('cancels one class on one date only, and frees that hour', () => {
  const semester: Semester = { ...FALL_2026, cancelled: [{ classId: 'cs', date: '2026-11-30' }] };
  expect(names(at(11, 30), semester)).toEqual(['MATH 241']);
  expect(names(at(12, 7), semester)).toEqual(['CS 124 Lecture', 'MATH 241']);
  const busy = classBusyTimes([cs124, math], at(11, 30), 0, semester);
  expect(busy.map((b) => b.start.getHours())).toEqual([13]);
});

it('keeps saved-place routines on breaks and after classes end', () => {
  expect(names(at(11, 26), FALL_2026)).toEqual(['ARC']);
  expect(names(at(12, 10), FALL_2026)).toEqual(['ARC']); // reading day: no classes
  expect(names(at(12, 14), FALL_2026)).toEqual([]); // finals week Monday: no classes, no ARC that day
});

it('meets every week with no semester, as before', () => {
  expect(names(at(11, 24))).toEqual(['MATH 241', 'ARC']);
  expect(findNextClassDay([cs124, math], at(11, 21, 9))?.date).toEqual(at(11, 23));
});

it('checks a stored semester', () => {
  expect(isSemester(FALL_2026)).toBe(true);
  expect(isSemester({ ...FALL_2026, lastClassDay: 'Dec 9' })).toBe(false);
  expect(isSemester(null)).toBe(false);
});

it('cancels a class for one day, only once, and undoes it', () => {
  const once = withCancelled(FALL_2026, 'cs', at(11, 30, 10));
  expect(once.cancelled).toEqual([{ classId: 'cs', date: '2026-11-30' }]);
  expect(withCancelled(once, 'cs', at(11, 30, 15))).toBe(once); // same day: nothing new
  expect(names(at(11, 30), once)).toEqual(['MATH 241']);
  const undone = withoutCancelled(once, 'cs', at(11, 30));
  expect(undone.cancelled).toEqual([]);
  expect(names(at(11, 30), undone)).toEqual(['CS 124 Lecture', 'MATH 241']);
});

it('refuses semester dates that are out of order or a nameless day off', () => {
  expect(semesterProblem(FALL_2026)).toBeNull();
  // Sample mode adds days off to this one, so its own dates have to pass too.
  expect(semesterProblem(SAMPLE_SEMESTER)).toBeNull();
  expect(semesterProblem({ ...FALL_2026, lastClassDay: '2026-08-01' })).toMatch(/last class day/);
  expect(semesterProblem({ ...FALL_2026, finalsEnd: '2026-12-01' })).toMatch(/Finals/);
  const backwards = { name: 'Fall Break', start: '2026-11-29', end: '2026-11-21' };
  expect(semesterProblem({ ...FALL_2026, daysOff: [backwards] })).toMatch(/Fall Break/);
  const nameless = { name: ' ', start: '2026-11-21', end: '2026-11-21' };
  expect(semesterProblem({ ...FALL_2026, daysOff: [nameless] })).toMatch(/name/);
});

it("knows when the dates are still the Registrar's, and reads stored dates as local days", () => {
  expect(isRegistrarCalendar(FALL_2026)).toBe(true);
  expect(isRegistrarCalendar(withCancelled(FALL_2026, 'cs', at(11, 30)))).toBe(true);
  expect(isRegistrarCalendar({ ...FALL_2026, readingDay: '2026-12-11' })).toBe(false);
  expect(dateFromKey('2026-11-29')).toEqual(at(11, 29));
});
