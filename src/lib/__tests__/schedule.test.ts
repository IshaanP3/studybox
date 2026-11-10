import { formatClockTime, relativeDayName } from '@/lib/format';
import {
  arriveByTime,
  busLeaveTime,
  type ClassMeeting,
  chooseTrip,
  classDayOn,
  findNextClassDay,
  parseSettingsInput,
  planMorning,
  validateClassInput,
  walkingLeaveTime,
} from '@/lib/schedule';

// Wednesday, October 7, 2026 (months are 0-based in the Date constructor).
const wednesday = (hours: number, minutes = 0) => new Date(2026, 9, 7, hours, minutes);

const cs124: ClassMeeting = {
  id: 'cs124',
  name: 'CS 124',
  building: 'Siebel Center',
  days: [1, 3, 5],
  startMinutes: 9 * 60,
  endMinutes: 9 * 60 + 50,
};

const math241: ClassMeeting = {
  id: 'math241',
  name: 'MATH 241',
  building: 'Altgeld Hall',
  days: [2, 4],
  startMinutes: 11 * 60,
  endMinutes: 11 * 60 + 50,
};

describe('morning math', () => {
  it('works back from the first class through walking, buffer, and prep time', () => {
    const leaveAt = walkingLeaveTime(wednesday(9), 15, 5);
    const plan = planMorning(leaveAt, wednesday(9), 45);
    expect(formatClockTime(plan.leaveAt)).toBe('8:40 AM');
    expect(formatClockTime(plan.wakeAt)).toBe('7:55 AM');
  });

  it('leaves in time to walk to the stop before the bus departs', () => {
    const leaveAt = busLeaveTime(wednesday(8, 48), 4);
    expect(formatClockTime(planMorning(leaveAt, wednesday(9), 30).wakeAt)).toBe('8:14 AM');
  });

  it('asks the bus planner to arrive early by the buffer', () => {
    expect(formatClockTime(arriveByTime(wednesday(9), 5))).toBe('8:55 AM');
  });

  it('can move the wake-up time to the previous evening for a very early class', () => {
    const plan = planMorning(walkingLeaveTime(wednesday(0, 30), 10, 0), wednesday(0, 30), 60);
    expect(plan.wakeAt.getDate()).toBe(6);
    expect(formatClockTime(plan.wakeAt)).toBe('11:20 PM');
  });
});

describe('findNextClassDay', () => {
  it('plans for today when the first class has not started yet', () => {
    const classDay = findNextClassDay([cs124, math241], wednesday(7));
    expect(classDay?.date.getDate()).toBe(7);
    expect(classDay?.classes.map((meeting) => meeting.id)).toEqual(['cs124']);
  });

  it('moves on to the next class day once the first class has started', () => {
    const classDay = findNextClassDay([cs124, math241], wednesday(9, 1));
    expect(classDay?.date.getDate()).toBe(8);
    expect(classDay?.classes.map((meeting) => meeting.id)).toEqual(['math241']);
  });

  it('sorts a day with several classes earliest first', () => {
    const lab = { ...cs124, id: 'lab', startMinutes: 8 * 60, endMinutes: 8 * 60 + 50 };
    const classDay = findNextClassDay([cs124, lab], wednesday(6));
    expect(classDay?.classes.map((meeting) => meeting.id)).toEqual(['lab', 'cs124']);
  });

  it('finds a once-a-week class a full week later', () => {
    const wednesdayOnly = { ...cs124, days: [3] };
    const classDay = findNextClassDay([wednesdayOnly], wednesday(10));
    expect(classDay?.date.getDate()).toBe(14);
  });

  it('returns nothing when there are no classes', () => {
    expect(findNextClassDay([], wednesday(7))).toBeNull();
  });
});

describe('relativeDayName', () => {
  it('names today, tomorrow, and later days', () => {
    const now = wednesday(20);
    expect(relativeDayName(new Date(2026, 9, 7), now)).toBe('Today');
    expect(relativeDayName(new Date(2026, 9, 8), now)).toBe('Tomorrow');
    expect(relativeDayName(new Date(2026, 9, 12), now)).toBe('Monday');
  });
});

describe('validateClassInput', () => {
  it('accepts a complete class', () => {
    const { id: _id, ...input } = cs124;
    expect(validateClassInput(input)).toEqual({});
  });

  it('rejects a class with no name, building, or days, or that ends before it starts', () => {
    const errors = validateClassInput({
      name: '  ',
      building: '',
      days: [],
      startMinutes: 10 * 60,
      endMinutes: 9 * 60,
    });
    expect(Object.keys(errors).sort()).toEqual(['building', 'days', 'name', 'time']);
  });
});

describe('parseSettingsInput', () => {
  it('trims the address and converts minutes to numbers', () => {
    expect(
      parseSettingsInput({
        homeAddress: ' 1010 W Green St ',
        prepMinutes: '45',
        bufferMinutes: '5',
      }),
    ).toEqual({ settings: { homeAddress: '1010 W Green St', prepMinutes: 45, bufferMinutes: 5 } });
  });

  it('rejects an empty address and minutes that are not whole numbers in range', () => {
    const result = parseSettingsInput({ homeAddress: '', prepMinutes: '4.5', bufferMinutes: '90' });
    expect('errors' in result && Object.keys(result.errors).sort()).toEqual([
      'bufferMinutes',
      'homeAddress',
      'prepMinutes',
    ]);
  });
});

describe('findNextClassDay with exams', () => {
  it('plans for an exam day even when no class meets that day', () => {
    // A Saturday exam (Oct 10), with only weekday classes saved.
    const exam = {
      id: 'mt',
      name: 'CS 124 Midterm',
      building: 'Foellinger Auditorium',
      start: new Date(2026, 9, 10, 10, 0),
      end: new Date(2026, 9, 10, 12, 0),
    };
    const classDay = findNextClassDay([cs124], new Date(2026, 9, 9, 12, 0), [exam]);
    expect(classDay?.date.getDate()).toBe(10);
    expect(classDay?.classes.map((meeting) => meeting.name)).toEqual(['CS 124 Midterm']);
  });

  it('puts an exam before a later class on the same day', () => {
    const exam = {
      id: 'quiz',
      name: 'MATH 241 Quiz',
      building: 'Altgeld Hall',
      start: new Date(2026, 9, 9, 8, 0),
      end: new Date(2026, 9, 9, 8, 30),
    };
    const classDay = findNextClassDay([cs124], wednesday(20), [exam]);
    expect(classDay?.classes.map((meeting) => meeting.id)).toEqual(['quiz', 'cs124']);
  });
});

describe('classDayOn', () => {
  it('lists a chosen day even after its classes have started', () => {
    const classDay = classDayOn(wednesday(15), [cs124, math241]);
    expect(classDay.date).toEqual(new Date(2026, 9, 7));
    expect(classDay.classes.map((meeting) => meeting.id)).toEqual(['cs124']);
  });

  it('returns an empty day when nothing meets', () => {
    expect(classDayOn(new Date(2026, 9, 10), [cs124, math241]).classes).toEqual([]);
  });
});

describe('chooseTrip', () => {
  const lab = {
    ...cs124,
    id: 'lab',
    name: 'CS 124 Lab',
    startMinutes: 14 * 60,
    endMinutes: 15 * 60,
  };

  it('shows the morning plan before the first class starts', () => {
    const trip = chooseTrip([cs124, lab], wednesday(7));
    expect(trip.kind).toBe('morning');
  });

  it('switches to the next class once the day has started', () => {
    const trip = chooseTrip([cs124, lab], wednesday(10));
    expect(trip.kind === 'next-class' && trip.nextClass.id).toBe('lab');
  });

  it("plans the next class day's morning after the last class", () => {
    const trip = chooseTrip([cs124, lab, math241], wednesday(16));
    expect(trip.kind).toBe('morning');
    expect(trip.kind === 'morning' && trip.doneForToday).toBe(true);
    expect(trip.kind === 'morning' && trip.classDay.date.getDate()).toBe(8);
  });

  it('has nothing to plan without classes', () => {
    expect(chooseTrip([], wednesday(10))).toEqual({ kind: 'none' });
  });
});
