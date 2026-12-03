/**
 * The bedtime reminder: "Bed by …" your sleep goal before tomorrow's wake-up, sent half an hour
 * earlier; real hours of sleep on the daylight-saving night; nothing when there's no wake-up
 * (a day off gives no first trip; see break-reminders.test.ts) or the time has passed; and the
 * whole set of reminders kept under iOS's limit.
 */
import { bedtimeReminder, capReminders, type FirstTrip, MAX_REMINDERS } from '@/lib/day-summaries';
import type { LeaveReminder } from '@/lib/leave-reminders';

function tripWaking(wakeAt: Date): FirstTrip {
  return {
    className: 'CS 124 Lecture',
    startsAt: new Date(wakeAt.getTime() + 2 * 3_600_000),
    wakeAt,
    leaveAt: new Date(wakeAt.getTime() + 3_600_000),
    weather: null,
  };
}

it('says to go to bed 8 hours before a 7:45 AM wake-up, sent half an hour earlier', () => {
  const wakeAt = new Date(2026, 11, 9, 7, 45);
  const reminder = bedtimeReminder({
    trip: tripWaking(wakeAt),
    sleepMinutes: 480,
    now: new Date(2026, 11, 8, 20),
  });
  expect(reminder).toEqual({
    id: 'leave-bedtime-2026-12-09',
    at: new Date(2026, 11, 8, 23, 15),
    title: 'Bed by 11:45 PM',
    body: '8 hours of sleep before your 7:45 AM wake-up for CS 124 Lecture.',
  });
});

it('counts real hours of sleep on the night the clocks fall back', () => {
  // Sun Nov 1, 2026: 2 AM CDT becomes 1 AM CST. 8 real hours before 7:00 AM is midnight on the clock.
  const wakeAt = new Date(2026, 10, 1, 7, 0);
  const reminder = bedtimeReminder({
    trip: tripWaking(wakeAt),
    sleepMinutes: 480,
    now: new Date(2026, 9, 31, 18),
  });
  expect(reminder?.title).toBe('Bed by 12:00 AM');
  expect(wakeAt.getTime() - (reminder?.at.getTime() ?? 0)).toBe(8.5 * 3_600_000);
});

it('uses the chosen sleep goal', () => {
  const reminder = bedtimeReminder({
    trip: tripWaking(new Date(2026, 11, 9, 7, 0)),
    sleepMinutes: 9 * 60,
    now: new Date(2026, 11, 8, 12),
  });
  expect(reminder?.title).toBe('Bed by 10:00 PM');
  expect(reminder?.body).toMatch(/^9 hours of sleep/);
});

it('sends nothing with no class tomorrow, no wake-up time, or a bedtime already past', () => {
  const now = new Date(2026, 11, 8, 20);
  expect(bedtimeReminder({ trip: null, sleepMinutes: 480, now })).toBeNull();
  const unplanned = { ...tripWaking(new Date(2026, 11, 9, 7, 45)), wakeAt: null };
  expect(bedtimeReminder({ trip: unplanned, sleepMinutes: 480, now })).toBeNull();
  const late = new Date(2026, 11, 8, 23, 30);
  expect(
    bedtimeReminder({
      trip: tripWaking(new Date(2026, 11, 9, 7, 45)),
      sleepMinutes: 480,
      now: late,
    }),
  ).toBeNull();
});

it('keeps the soonest reminders, at most 50, so iOS never drops any of the app’s alerts', () => {
  const start = new Date(2026, 11, 8, 6).getTime();
  const many: LeaveReminder[] = Array.from({ length: 70 }, (_, index) => ({
    id: `leave-${index}`,
    at: new Date(start + (70 - index) * 10 * 60_000),
    title: `Reminder ${index}`,
    body: '',
  }));
  const kept = capReminders(many);
  expect(MAX_REMINDERS).toBeLessThan(64);
  expect(kept).toHaveLength(MAX_REMINDERS);
  expect(kept[0].at.getTime()).toBe(Math.min(...many.map((r) => r.at.getTime())));
  expect(kept.every((r, i) => i === 0 || r.at >= kept[i - 1].at)).toBe(true);
});
