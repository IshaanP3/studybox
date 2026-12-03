import type { BusRide, CommuteRoute } from '@/lib/google-routes';
import {
  chooseBusOption,
  legRouteRequest,
  remindersForLeg,
  type TripLeg,
  upcomingLegs,
} from '@/lib/leave-reminders';
import type { ClassDay, ClassMeeting } from '@/lib/schedule';

// Monday, October 26, 2026.
const at = (hours: number, minutes = 0) => new Date(2026, 9, 26, hours, minutes);
const home = { latitude: 40.1, longitude: -88.22 };

function meeting(id: string, building: string, startHour: number): ClassMeeting {
  return {
    id,
    name: id,
    building,
    days: [1],
    startMinutes: startHour * 60,
    endMinutes: startHour * 60 + 50,
  };
}

const monday: ClassDay = {
  date: at(0),
  classes: [
    meeting('CS 124', 'Foellinger Auditorium', 10),
    meeting('MATH 241', 'Altgeld Hall', 11),
    meeting('MATH 241 Discussion', 'Altgeld Hall', 12),
    meeting('Club', '', 13),
    meeting('RHET 105', 'English Building', 14),
  ],
};

describe('upcomingLegs', () => {
  it('goes to the first class from home and to each later class from the one before', () => {
    expect(
      upcomingLegs(monday, home, at(8)).map((leg) => [leg.meeting.id, leg.from, leg.origin]),
    ).toEqual([
      ['CS 124', 'home', home],
      ['MATH 241', 'class', 'Foellinger Auditorium, University of Illinois Urbana-Champaign'],
      // The discussion is in the same building, and the club has no building to plan for, so
      // RHET 105 is planned from Altgeld, the last place with a building.
      ['RHET 105', 'class', 'Altgeld Hall, University of Illinois Urbana-Champaign'],
    ]);
  });

  it('skips classes that already started', () => {
    expect(upcomingLegs(monday, home, at(10, 30)).map((leg) => leg.meeting.id)).toEqual([
      'MATH 241',
      'RHET 105',
    ]);
  });
});

const walkRoute = (minutes: number): CommuteRoute => ({
  minutes,
  start: home,
  end: home,
  segments: [],
  rides: [],
  walkToFirstStopMinutes: 0,
  options: [],
});

function busOption(departHour: number, departMinute: number, walkToStop: number): CommuteRoute {
  const ride: BusRide = {
    lineShortName: '22',
    lineName: 'Illini',
    color: '#5A1D5A',
    textColor: '#FFFFFF',
    headsign: 'Campus',
    departureStop: 'Gregory at Third',
    departureStopLocation: null,
    arrivalStop: 'Krannert Center',
    departsAt: at(departHour, departMinute),
    arrivesAt: at(departHour, departMinute + 10),
  };
  return { ...walkRoute(walkToStop + 12), rides: [ride], walkToFirstStopMinutes: walkToStop };
}

const leg: TripLeg = {
  meeting: meeting('CS 124', 'Foellinger Auditorium', 10),
  classStartsAt: at(10),
  origin: home,
  from: 'home',
};

describe('remindersForLeg', () => {
  it('walking: a heads-up 10 minutes before leaving, then leave now', () => {
    // 26 min walk, arriving 5 min early for 10:00: leave at 9:29.
    expect(remindersForLeg(leg, 'walk', walkRoute(26), 5, at(8))).toEqual([
      {
        id: `leave-CS 124-${at(10).getTime()}-heads-up`,
        at: at(9, 19),
        title: 'Leave in 10 min for CS 124',
        body: '26 min walk to Foellinger Auditorium for 10:00 AM.',
      },
      {
        id: `leave-CS 124-${at(10).getTime()}-now`,
        at: at(9, 29),
        title: 'Leave now for CS 124',
        body: 'Walk 26 min to Foellinger Auditorium to make 10:00 AM.',
      },
    ]);
  });

  it('bus: names the bus, the stop, and how soon it leaves', () => {
    // The 22 leaves at 9:12 and the stop is 4 min away: leave at 9:08.
    const [headsUp, leaveNow] = remindersForLeg(leg, 'bus', busOption(9, 12, 4), 5, at(8));
    expect([headsUp.at, headsUp.body]).toEqual([
      at(8, 58),
      'Take the 22 Illini at 9:12 AM from Gregory at Third (4 min walk to the stop).',
    ]);
    expect([leaveNow.at, leaveNow.body]).toEqual([
      at(9, 8),
      '22 Illini leaves Gregory at Third in 4 min, at 9:12 AM.',
    ]);
  });

  it('leaves out reminders whose time has passed', () => {
    expect(
      remindersForLeg(leg, 'bus', busOption(9, 12, 4), 5, at(9)).map((reminder) => reminder.title),
    ).toEqual(['Leave now for CS 124']);
  });
});

describe('remindersForLeg in bad weather', () => {
  const snow = {
    kind: 'snow' as const,
    label: 'Snow (80%) at 9 AM · feels like 18°F',
    extraWalkMinutes: 8,
    inWords: 'in snow',
  };

  it('moves a walk 8 minutes earlier in snow and says why', () => {
    const [headsUp, leaveNow] = remindersForLeg(leg, 'walk', walkRoute(26), 5, at(8), snow);
    expect([headsUp.at, leaveNow.at]).toEqual([at(9, 11), at(9, 21)]);
    expect(leaveNow.body).toBe(
      'Walk 26 min to Foellinger Auditorium to make 10:00 AM. Snow (80%) at 9 AM · feels like 18°F, so leave 8 min early. The bus might be better.',
    );
  });

  it("mentions the weather on a bus trip without moving the bus's time", () => {
    const [, leaveNow] = remindersForLeg(leg, 'bus', busOption(9, 12, 4), 5, at(8), snow);
    expect(leaveNow.at).toEqual(at(9, 8));
    expect(leaveNow.body).toBe(
      '22 Illini leaves Gregory at Third in 4 min, at 9:12 AM. Snow (80%) at 9 AM · feels like 18°F.',
    );
  });
});

describe('chooseBusOption', () => {
  const route: CommuteRoute = {
    ...busOption(9, 25, 4),
    options: [busOption(8, 40, 4), busOption(9, 12, 4), busOption(9, 25, 4)],
  };

  it('picks the latest bus you can still catch', () => {
    expect(chooseBusOption(route, at(8))?.rides[0].departsAt).toEqual(at(9, 25));
    expect(chooseBusOption(route, at(9, 22))).toBeNull();
  });
});

describe('legRouteRequest', () => {
  it('asks for a bus that arrives before the buffer, and a plain walk', () => {
    expect(legRouteRequest(leg, 'bus', 5)).toMatchObject({ mode: 'bus', arriveBy: at(9, 55) });
    expect(legRouteRequest(leg, 'walk', 5)).not.toHaveProperty('arriveBy');
  });
});

describe('chooseBusOption on a day with almost no buses', () => {
  // Thanksgiving: the only bus Google finds for a 10:00 class leaves at 12:49 AM.
  const nightBus = busOption(0, 49, 4);
  const arriveBy = at(9, 55);

  it('offers no bus when the only one gets there hours early', () => {
    expect(chooseBusOption({ ...nightBus, options: [nightBus] }, at(0, 0), arriveBy)).toBeNull();
  });

  it('still offers a bus that gets there in time, and keeps the old behavior without arriveBy', () => {
    const usual = busOption(9, 12, 4);
    const route = { ...usual, options: [nightBus, usual] };
    expect(chooseBusOption(route, at(0, 0), arriveBy)?.rides[0].departsAt).toEqual(at(9, 12));
    expect(chooseBusOption({ ...nightBus, options: [nightBus] }, at(0, 0))).not.toBeNull();
  });
});
