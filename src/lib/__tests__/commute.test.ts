import { chooseAfterMissing, isMissed } from '@/lib/commute';
import type { CommuteRoute } from '@/lib/google-routes';

// Monday, October 26, 2026; class at 10:00.
const at = (hours: number, minutes = 0) => new Date(2026, 9, 26, hours, minutes);
const here = { latitude: 40.1, longitude: -88.22 };

/** A bus option: the first bus leaves at `departs`, the stop is `walkToStop` min away. */
function option(line: string, departs: Date, walkToStop: number, minutes: number): CommuteRoute {
  return {
    minutes,
    start: here,
    end: here,
    segments: [],
    rides: [
      {
        lineShortName: line,
        lineName: '',
        color: '#000000',
        textColor: '#FFFFFF',
        headsign: '',
        departureStop: 'Gregory at Third',
        departureStopLocation: null,
        arrivalStop: 'Krannert Center',
        departsAt: departs,
        arrivesAt: departs,
      },
    ],
    walkToFirstStopMinutes: walkToStop,
    options: [],
  };
}

const scheduled = (route: CommuteRoute) => route.rides[0].departsAt;
// The 22 leaves at 9:40 (leave 9:36, arrive 9:56); the 13 at 9:50 (leave 9:46, arrive 10:06).
const later = [option('22', at(9, 40), 4, 20), option('13', at(9, 50), 4, 20)];

describe('chooseAfterMissing', () => {
  it('takes the next bus when it beats walking', () => {
    const choice = chooseAfterMissing(later, 35, at(9, 30), scheduled);
    expect(choice).toMatchObject({ kind: 'bus', arriveAt: at(9, 56), walkArriveAt: at(10, 5) });
    expect(choice?.kind === 'bus' && choice.option.rides[0].lineShortName).toBe('22');
  });

  it('walks when walking gets there first', () => {
    expect(chooseAfterMissing(later, 20, at(9, 30), scheduled)).toEqual({
      kind: 'walk',
      arriveAt: at(9, 50),
      busArriveAt: at(9, 56),
    });
  });

  it("uses MTD's live time: a late 22 makes walking the better choice", () => {
    const live = (route: CommuteRoute) =>
      route.rides[0].lineShortName === '22' ? at(9, 52) : scheduled(route);
    expect(chooseAfterMissing(later, 35, at(9, 30), live)).toMatchObject({
      kind: 'walk',
      arriveAt: at(10, 5),
      busArriveAt: at(10, 6),
    });
  });

  it('skips a bus you can no longer reach the stop for', () => {
    const choice = chooseAfterMissing(later, null, at(9, 38), scheduled);
    expect(choice?.kind === 'bus' && choice.option.rides[0].lineShortName).toBe('13');
  });

  it('has nothing to suggest with no bus to catch and no walking time yet', () => {
    expect(chooseAfterMissing(later, null, at(9, 55), scheduled)).toBeNull();
  });
});

describe('isMissed', () => {
  it('allows a minute of slack after the leave time', () => {
    expect(
      [at(9, 30), at(9, 29), at(9, 28)].map((leaveAt) => isMissed(leaveAt, at(9, 30))),
    ).toEqual([false, false, true]);
  });
});
