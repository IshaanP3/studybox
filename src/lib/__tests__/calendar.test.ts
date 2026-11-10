import {
  blockSpan,
  COURSE_PALETTE,
  courseColor,
  courseKey,
  layoutDay,
  startOfWeek,
} from '@/lib/calendar';
import type { ClassMeeting } from '@/lib/schedule';

function meeting(id: string, start: number, end: number): ClassMeeting {
  return {
    id,
    name: id,
    building: 'Siebel Center',
    days: [1],
    startMinutes: start,
    endMinutes: end,
  };
}

describe('blockSpan', () => {
  it('places a class by its time within the 7 AM to 10 PM view', () => {
    // 9:00 to 10:00 is 2 hours into a 15-hour view, and one hour long.
    expect(blockSpan(meeting('a', 9 * 60, 10 * 60))).toEqual({ top: 2 / 15, height: 1 / 15 });
  });

  it('keeps early and late classes inside the view', () => {
    const early = blockSpan(meeting('early', 6 * 60, 8 * 60));
    expect(early.top).toBe(0);
    expect(early.height).toBeCloseTo(1 / 15);
  });
});

describe('layoutDay', () => {
  it('gives classes that do not overlap the full width', () => {
    const blocks = layoutDay([meeting('a', 540, 590), meeting('b', 600, 650)]);
    expect(blocks.map(({ column, columns }) => [column, columns])).toEqual([
      [0, 1],
      [0, 1],
    ]);
  });

  it('puts overlapping classes side by side', () => {
    const blocks = layoutDay([
      meeting('lecture', 540, 650),
      meeting('lab', 600, 700),
      meeting('later', 720, 780),
    ]);
    expect(blocks.map(({ meeting: m, column, columns }) => [m.id, column, columns])).toEqual([
      ['lecture', 0, 2],
      ['lab', 1, 2],
      ['later', 0, 1],
    ]);
  });
});

describe('courseColor', () => {
  it('gives a course the same color however it is written', () => {
    const color = courseColor('CS 124', 'dark');
    expect(['cs124', 'CS  124', 'cs 124'].map((name) => courseColor(name, 'dark'))).toEqual([
      color,
      color,
      color,
    ]);
  });

  it('matches classes and to-dos from the same course', () => {
    expect(courseKey('CS 124 Lecture')).toBe('CS124');
    expect(courseColor('CS 124 Lecture', 'dark')).toBe(courseColor('CS 124', 'dark'));
    expect(courseColor('CS 124 Lab', 'light')).toBe(courseColor('CS 124', 'light'));
    expect(courseColor('MATH 241 Discussion', 'dark')).toBe(courseColor('math241', 'dark'));
  });

  it('usually gives different courses different colors', () => {
    const courses = ['CS 124', 'MATH 241', 'RHET 105', 'CHEM 102', 'PHYS 211', 'ECON 102'];
    const colors = new Set(courses.map((course) => courseColor(course, 'dark')));
    expect(colors.size).toBeGreaterThanOrEqual(4);
  });

  it('still gives a stable color to a name with no course code', () => {
    expect(courseKey('ARC')).toBe('arc');
    expect(courseColor('ARC', 'dark')).toBe(courseColor(' arc ', 'dark'));
  });

  it('uses the same slot in the light and dark palettes', () => {
    const slot = COURSE_PALETTE.dark.indexOf(courseColor('CS 124', 'dark') as never);
    expect(courseColor('CS 124', 'light')).toBe(COURSE_PALETTE.light[slot]);
  });
});

describe('startOfWeek', () => {
  it('starts weeks on Monday', () => {
    // Sunday, Oct 18, 2026 belongs to the week starting Monday, Oct 12.
    expect(startOfWeek(new Date(2026, 9, 18, 15, 0))).toEqual(new Date(2026, 9, 12));
    expect(startOfWeek(new Date(2026, 9, 12, 9, 0))).toEqual(new Date(2026, 9, 12));
  });
});
