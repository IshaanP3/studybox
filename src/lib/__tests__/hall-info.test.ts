import {
  DEFAULT_HALL_INFO,
  describeOpenHours,
  describeQuietHours,
  hoursProblem,
  hoursStatus,
  packageReminderTimes,
  phoneProblem,
  telLink,
} from '@/lib/hall-info';
import { hallFormErrors } from '@/components/hall-card';

// Friday, Nov 6, 2026; Saturday is the 7th.
const at = (day: number, hours: number, minutes = 0) => new Date(2026, 10, day, hours, minutes);
const desk = DEFAULT_HALL_INFO.deskHours;
const weekdays10to5 = { days: [1, 2, 3, 4, 5], startMinutes: 10 * 60, endMinutes: 17 * 60 };
const quiet = { days: [0, 1, 2, 3, 4, 5, 6], startMinutes: 22 * 60, endMinutes: 8 * 60 };

describe('hours', () => {
  it('says when the desk is open and when it opens', () => {
    expect(describeOpenHours('Front desk', desk, at(6, 12))).toBe('Front desk open until 3 AM');
    expect(describeOpenHours('Front desk', desk, at(6, 4))).toBe('Front desk opens at 6 AM');
  });

  it('keeps hours past midnight open after midnight', () => {
    expect(hoursStatus(desk, at(6, 1))).toEqual({ open: true, until: at(6, 3) });
  });

  it('opens tomorrow, or on a later weekday after a closed day', () => {
    expect(describeOpenHours('Package pickup', weekdays10to5, at(5, 18))).toBe(
      'Package pickup opens tomorrow at 10 AM',
    );
    // Closed Saturday and Sunday: next open Monday.
    expect(describeOpenHours('Package pickup', weekdays10to5, at(7, 12))).toBe(
      'Package pickup opens Monday at 10 AM',
    );
  });

  it('says when quiet hours are on, and when they start', () => {
    expect(describeQuietHours(quiet, at(6, 23))).toBe('Quiet hours now, until 8 AM');
    expect(describeQuietHours(quiet, at(6, 15))).toBe('Quiet hours start at 10 PM');
  });
});

describe('package reminders', () => {
  it('nudges an hour later when pickup is open, then at each opening for a week', () => {
    const times = packageReminderTimes(weekdays10to5, at(6, 14), at(6, 14));
    expect(times.map((time) => time.at)).toEqual([
      at(6, 15),
      at(9, 10),
      at(10, 10),
      at(11, 10),
      at(12, 10),
      at(13, 10),
    ]);
    expect(times[0].closesAt).toEqual(at(6, 17));
  });

  it('waits for the next opening when pickup is closed', () => {
    expect(packageReminderTimes(weekdays10to5, at(6, 18), at(6, 18))[0].at).toEqual(at(9, 10));
  });

  it('skips the hour-later nudge when pickup closes before then', () => {
    expect(packageReminderTimes(weekdays10to5, at(6, 16, 30), at(6, 16, 30))[0].at).toEqual(
      at(9, 10),
    );
  });
});

describe('the edit form', () => {
  it('needs 10-digit phone numbers and at least one day of hours', () => {
    expect(phoneProblem('217-333-165')).toBe('Enter a 10-digit phone number.');
    expect(phoneProblem('(217) 333-1651')).toBeNull();
    expect(hoursProblem({ ...weekdays10to5, days: [] })).toBe('Pick at least one day.');
    expect(hoursProblem({ ...weekdays10to5, endMinutes: 600 })).toMatch(/same time/);
    expect(
      hallFormErrors({
        ...DEFAULT_HALL_INFO,
        deskPhone: '217333165',
        pickupHours: { ...weekdays10to5, days: [] },
      }),
    ).toEqual({ deskPhone: 'Enter a 10-digit phone number.', pickup: 'Pick at least one day.' });
    expect(hallFormErrors(DEFAULT_HALL_INFO)).toEqual({});
  });

  it('dials digits only', () => {
    expect(telLink('217-333-1651')).toBe('tel:2173331651');
  });
});
