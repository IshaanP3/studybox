import { addTime, headsUpAt, isDone, minutesLeft, progress, startTimer } from '@/lib/laundry';

const at = (hours: number, minutes = 0, seconds = 0) =>
  new Date(2026, 10, 6, hours, minutes, seconds);

describe('laundry timers', () => {
  const washer = startTimer('washer', 32, at(21, 10));

  it('counts whole minutes left, rounding up', () => {
    expect(minutesLeft(washer, at(21, 10))).toBe(32);
    expect(minutesLeft(washer, at(21, 24, 30))).toBe(18);
    expect(minutesLeft(washer, at(21, 41, 30))).toBe(1);
    expect(minutesLeft(washer, at(21, 50))).toBe(0);
    // A clock a few seconds behind the start still says 32, not 33.
    expect(minutesLeft(washer, at(21, 9, 50))).toBe(32);
  });

  it('knows how far along it is and when it is done', () => {
    expect(progress(washer, at(21, 26))).toBe(0.5);
    expect(progress(washer, at(22))).toBe(1);
    expect(isDone(washer, at(21, 41, 59))).toBe(false);
    expect(isDone(washer, at(21, 42))).toBe(true);
  });

  it('adds 5 minutes to the end', () => {
    const longer = addTime(washer, 5);
    expect(new Date(longer.endsAt)).toEqual(at(21, 47));
    expect(minutesLeft(longer, at(21, 42))).toBe(5);
  });

  it('gives a heads-up 5 minutes before the end', () => {
    expect(headsUpAt(washer)).toEqual(at(21, 37));
    expect(headsUpAt(addTime(washer, 5))).toEqual(at(21, 42));
  });

  it('skips the heads-up for a cycle of 5 minutes or less', () => {
    expect(headsUpAt(startTimer('dryer', 1, at(21)))).toBeNull();
    expect(headsUpAt(startTimer('dryer', 5, at(21)))).toBeNull();
  });
});
