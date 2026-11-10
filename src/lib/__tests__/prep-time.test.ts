import {
  dayKey,
  learnedPrep,
  type MorningLog,
  morningQuestion,
  morningsToGo,
  prepMinutesOf,
  prepTimeToUse,
  recordMorning,
} from '@/lib/prep-time';

// Monday, October 26, 2026; first class at 10:00.
const at = (hours: number, minutes = 0, day = 26) => new Date(2026, 9, day, hours, minutes);
const firstClass = at(10);

/** A complete morning `day` days into October: up at 7:00, leaving `prep` minutes later. */
function morning(day: number, prep: number): MorningLog {
  return {
    date: dayKey(at(7, 0, day)),
    wakeAt: at(7, 0, day).toISOString(),
    leaveAt: at(7, prep, day).toISOString(),
  };
}

const ask = (logs: MorningLog[], now: Date, classAt: Date | null = firstClass) =>
  morningQuestion({ logs, firstClassStartsAt: classAt, now });

describe('morningQuestion', () => {
  it('asks "Just woke up?" on a class morning, then "Heading out?" 5 minutes after', () => {
    expect(ask([], at(7))).toBe('wake');
    const up = recordMorning([], at(7), 'wake');
    expect(ask(up, at(7, 3))).toBeNull();
    expect(ask(up, at(7, 40))).toBe('leave');
    expect(ask(recordMorning(up, at(7, 40), 'leave'), at(7, 50))).toBeNull();
  });

  it('stays quiet before 4 AM, after the first class starts, and on days without class', () => {
    expect(ask([], at(3, 30))).toBeNull();
    expect(ask([], at(10))).toBeNull();
    expect(ask([], at(7), null)).toBeNull();
  });

  it('stops for the rest of the morning after "Skip today"', () => {
    expect(ask(recordMorning([], at(7), 'skip'), at(8))).toBeNull();
  });

  it('starts fresh the next morning', () => {
    const yesterday = [morning(25, 40)];
    expect(ask(yesterday, at(7))).toBe('wake');
  });
});

describe('learnedPrep', () => {
  it('waits for 5 complete mornings', () => {
    const four = [21, 22, 23, 24].map((day) => morning(day, 40));
    expect(learnedPrep(four)).toBeNull();
    expect(morningsToGo(four)).toBe(1);
    expect(prepTimeToUse(45, four)).toEqual({ minutes: 45, learnedFrom: null });
  });

  it('uses the middle of the last 7, so one slow morning does not throw it off', () => {
    const week = [
      morning(16, 90), // Too old: only the last 7 count.
      morning(19, 35),
      morning(20, 38),
      morning(21, 40),
      morning(22, 42),
      morning(23, 39),
      morning(24, 120), // One very slow morning.
      morning(25, 36),
    ];
    expect(learnedPrep(week)).toEqual({ minutes: 39, mornings: 7 });
    expect(prepTimeToUse(45, week)).toEqual({ minutes: 39, learnedFrom: 7 });
  });

  it('ignores skipped, unfinished, and impossible mornings', () => {
    const logs: MorningLog[] = [
      { date: '2026-10-20', skipped: true },
      { date: '2026-10-21', wakeAt: at(7, 0, 21).toISOString() },
      morning(22, 2), // Two minutes: a mistaken tap.
    ];
    expect(logs.map(prepMinutesOf)).toEqual([null, null, null]);
    expect(morningsToGo(logs)).toBe(5);
  });
});

describe('recordMorning', () => {
  it("keeps one entry per day and updates today's", () => {
    const logs = recordMorning(recordMorning([morning(25, 40)], at(7), 'wake'), at(7, 42), 'leave');
    expect(logs.map((log) => [log.date, prepMinutesOf(log)])).toEqual([
      ['2026-10-25', 40],
      ['2026-10-26', 42],
    ]);
  });
});
