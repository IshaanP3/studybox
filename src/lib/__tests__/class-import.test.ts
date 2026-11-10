import {
  buildingFromLocation,
  calendarItemsFromIcs,
  categorizeWithRules,
  type EventGroup,
  groupCalendarItems,
  isClassAlreadyAdded,
  isSameClass,
  isTodoAlreadyAdded,
  removeDuplicateClasses,
  sortWithRules,
} from '@/lib/class-import';

// Thursday, October 8, 2026, noon.
const now = new Date(2026, 9, 8, 12, 0);

const sampleIcs = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'BEGIN:VEVENT',
  'SUMMARY:CS 124 AL1 - Intro to Computer Science I',
  'LOCATION:1404 Siebel Center for Comp Sci',
  'DTSTART;TZID=America/Chicago:20260824T090000',
  'DTEND;TZID=America/Chicago:20260824T095000',
  'RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;UNTIL=20261211T235959Z',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'SUMMARY:MATH 241 BD1 - Calculus III',
  // A folded line: the location continues on the next line, which starts with a space.
  'LOCATION:Altgeld Hall 31',
  ' 4',
  'DTSTART;TZID=America/Chicago:20260825T110000',
  'DTEND;TZID=America/Chicago:20260825T115000',
  'RRULE:FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20261211T235959Z',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'SUMMARY:Last spring\\, already over',
  'LOCATION:Lincoln Hall 1000',
  'DTSTART:20260112T150000',
  'DTEND:20260112T155000',
  'RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20260501T000000Z',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'SUMMARY:CS 124 MT',
  'LOCATION:Foellinger Auditorium',
  'DTSTART:20261015T190000',
  'DTEND:20261015T210000',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

function group(overrides: Partial<EventGroup>): EventGroup {
  return {
    title: 'Something',
    building: 'Siebel Center',
    days: [1],
    startMinutes: 9 * 60,
    endMinutes: 10 * 60,
    repeats: false,
    occurrences: 1,
    nextStart: new Date(2026, 9, 12, 9, 0),
    nextEnd: new Date(2026, 9, 12, 10, 0),
    ...overrides,
  };
}

describe('importing an .ics schedule', () => {
  it('finds weekly classes and a one-time midterm, and skips last semester', () => {
    const events = sortWithRules(groupCalendarItems(calendarItemsFromIcs(sampleIcs, now), now));
    expect(
      events.map(({ name, category, building, days, startMinutes }) => ({
        name,
        category,
        building,
        days,
        startMinutes,
      })),
    ).toEqual([
      {
        name: 'CS 124 AL1 - Intro to Computer Science I',
        category: 'class',
        building: 'Siebel Center for Comp Sci',
        days: [1, 3, 5],
        startMinutes: 9 * 60,
      },
      {
        name: 'MATH 241 BD1 - Calculus III',
        category: 'class',
        building: 'Altgeld Hall',
        days: [2, 4],
        startMinutes: 11 * 60,
      },
      {
        name: 'CS 124 MT',
        category: 'exam',
        building: 'Foellinger Auditorium',
        days: [4],
        startMinutes: 19 * 60,
      },
    ]);
  });

  it('works out when a repeating class next meets, not when it first started in August', () => {
    const [lecture] = groupCalendarItems(calendarItemsFromIcs(sampleIcs, now), now);
    // Thursday noon, so the next Monday/Wednesday/Friday 9 AM is Friday the 9th.
    expect(lecture.nextStart).toEqual(new Date(2026, 9, 9, 9, 0));
  });

  it('rejects a file that is not a calendar', () => {
    expect(() => calendarItemsFromIcs('name,email\nIshaan,x', now)).toThrow("isn't a calendar");
  });
});

describe('groupCalendarItems', () => {
  const at = (day: number, hours: number, minutes = 0) => new Date(2026, 9, day, hours, minutes);

  it('combines separate calendar events at the same time into one weekly group', () => {
    const lecture = { title: 'CS 124', location: 'Siebel Center 1404', repeats: true };
    const groups = groupCalendarItems(
      [
        { ...lecture, start: at(12, 9), end: at(12, 9, 50) },
        { ...lecture, start: at(14, 9), end: at(14, 9, 50) },
        { ...lecture, start: at(16, 9), end: at(16, 9, 50) },
      ],
      now,
    );
    expect(groups).toHaveLength(1);
    expect(groups[0].days).toEqual([1, 3, 5]);
    expect(groups[0].building).toBe('Siebel Center');
  });

  it('keeps upcoming one-time events and drops ones already over', () => {
    const groups = groupCalendarItems(
      [
        {
          title: 'Garba Night',
          location: 'ARC',
          repeats: false,
          start: at(10, 20),
          end: at(10, 23),
        },
        { title: 'Old Quiz', location: 'CIF', repeats: false, start: at(1, 9), end: at(1, 10) },
      ],
      now,
    );
    expect(groups.map((found) => found.title)).toEqual(['Garba Night']);
  });
});

describe('categorizeWithRules', () => {
  it('sorts exams, assignments, classes, and everything else', () => {
    expect(categorizeWithRules(group({ title: 'CS 124 MT' }))).toBe('exam');
    expect(categorizeWithRules(group({ title: 'MATH 241 Quiz 3' }))).toBe('exam');
    expect(categorizeWithRules(group({ title: 'ENG 100 essay due', building: '' }))).toBe(
      'assignment',
    );
    expect(categorizeWithRules(group({ title: 'CS 124 Lecture', repeats: true }))).toBe('class');
    expect(categorizeWithRules(group({ title: 'CS 124 work', repeats: true }))).toBe('other');
    expect(categorizeWithRules(group({ title: 'Free Garba Night', building: '' }))).toBe('other');
    expect(categorizeWithRules(group({ title: 'Club', repeats: true, building: '' }))).toBe(
      'other',
    );
  });
});

describe('buildingFromLocation', () => {
  it('drops room numbers before or after the building', () => {
    expect(buildingFromLocation('1404 Siebel Center for Comp Sci')).toBe(
      'Siebel Center for Comp Sci',
    );
    expect(buildingFromLocation('Altgeld Hall 314')).toBe('Altgeld Hall');
    expect(buildingFromLocation('Room 1002 Lincoln Hall')).toBe('Lincoln Hall');
    expect(buildingFromLocation('Foellinger Auditorium')).toBe('Foellinger Auditorium');
  });

  it('reads the U of I schedule\x27s "Campus: … Building: … Room: …" format', () => {
    // The real format from Ishaan's export; the whole string sent Google to the wrong place.
    expect(
      buildingFromLocation(
        'Campus: Urbana-Champaign Building: Campus Instructional Facility Room:',
      ),
    ).toBe('Campus Instructional Facility');
    expect(
      buildingFromLocation(
        'Campus: Urbana-Champaign Building: Siebel Center for Comp Sci Room: 1404',
      ),
    ).toBe('Siebel Center for Comp Sci');
  });
});

describe('already added', () => {
  it('matches a saved class with the same name, time, and days', () => {
    const [lecture] = sortWithRules([group({ title: 'CS 124', days: [1, 3, 5], repeats: true })]);
    const saved = { ...lecture, id: 'x', name: 'cs 124' };
    expect(isClassAlreadyAdded(lecture, [saved])).toBe(true);
    expect(isClassAlreadyAdded(lecture, [{ ...saved, startMinutes: 600 }])).toBe(false);
  });

  it('matches a saved to-do with the same name and due time', () => {
    const [midterm] = sortWithRules([group({ title: 'CS 124 Midterm' })]);
    const saved = {
      id: 't',
      title: 'CS 124 Midterm',
      dueAt: midterm.nextStart.toISOString(),
      done: false,
      createdAt: now.toISOString(),
    };
    expect(isTodoAlreadyAdded(midterm, [saved])).toBe(true);
    expect(isTodoAlreadyAdded(midterm, [{ ...saved, dueAt: null }])).toBe(false);
  });
});

describe('removeDuplicateClasses', () => {
  const lecture = {
    id: 'a',
    name: 'CS 124 AL1 - Intro to Computer Science I',
    building: 'Siebel Center for Comp Sci',
    days: [1, 3, 5],
    startMinutes: 9 * 60,
    endMinutes: 9 * 60 + 50,
  };

  it('treats a renamed re-import at the same days, times, and building as a duplicate', () => {
    const renamed = { ...lecture, id: 'b', name: 'CS 124 Lecture', days: [5, 3, 1] };
    const discussion = { ...lecture, id: 'c', name: 'CS 124 Lab', startMinutes: 14 * 60 };
    expect(removeDuplicateClasses([lecture, renamed, discussion]).map((c) => c.id)).toEqual([
      'a',
      'c',
    ]);
  });

  it('matches an old U of I location and its cleaned-up building', () => {
    const old = {
      ...lecture,
      id: 'old',
      building: 'Campus: Urbana-Champaign Building: Siebel Center for Comp Sci Room: 1404',
    };
    expect(removeDuplicateClasses([old, { ...lecture, name: 'CS 124 Lecture' }])).toHaveLength(1);
  });

  it('keeps two different classes in the same room at different times', () => {
    expect(
      removeDuplicateClasses([lecture, { ...lecture, id: 'z', startMinutes: 600 }]),
    ).toHaveLength(2);
  });
});

describe('isSameClass', () => {
  it('counts the same days and times as one class even when name and building differ', () => {
    const old = {
      name: 'CS 124 AL1 - Intro to Computer Science I',
      building: 'Siebel Center for Comp Sci',
      days: [1, 3, 5],
      startMinutes: 540,
      endMinutes: 590,
    };
    expect(isSameClass(old, { ...old, name: 'CS 124 Lecture', building: 'Siebel Center' })).toBe(
      true,
    );
    expect(isSameClass(old, { ...old, days: [2, 4] })).toBe(false);
  });
});
