import {
  describeRoutine,
  isSavedPlace,
  type SavedPlace,
  tripMeetings,
  visitMeetings,
} from '@/lib/places';
import { chooseTrip, type ClassMeeting } from '@/lib/schedule';

const arc: SavedPlace = {
  id: 'arc',
  name: 'ARC',
  found: {
    formattedAddress: '201 E Peabody Dr, Champaign, IL 61820',
    latitude: 40.1015,
    longitude: -88.2363,
  },
  routine: { days: [1, 3, 5], startMinutes: 17 * 60, endMinutes: 18 * 60 + 30 },
};
const grainger: SavedPlace = { ...arc, id: 'grainger', name: 'Grainger Library', routine: null };

const lecture: ClassMeeting = {
  id: 'cs124',
  name: 'CS 124 Lecture',
  building: 'Foellinger Auditorium',
  days: [1, 3, 5],
  startMinutes: 10 * 60,
  endMinutes: 10 * 60 + 50,
};

describe('visitMeetings', () => {
  it('turns places with a routine into weekly visits that go to the address Google found', () => {
    expect(visitMeetings([arc, grainger])).toEqual([
      {
        id: 'visit-arc',
        name: 'ARC',
        building: '201 E Peabody Dr, Champaign, IL 61820',
        days: [1, 3, 5],
        startMinutes: 17 * 60,
        endMinutes: 18 * 60 + 30,
      },
    ]);
  });

  it('plans the trip to a visit after the last class, like a class', () => {
    // Monday at noon: the lecture is over, so the next trip is to the ARC.
    const trip = chooseTrip(tripMeetings([lecture], [arc]), new Date(2026, 9, 26, 12));
    expect(trip.kind === 'next-class' && trip.nextClass.name).toBe('ARC');
  });
});

describe('describeRoutine', () => {
  it('reads like the class list', () => {
    expect(describeRoutine(arc.routine)).toBe('M W F 5:00 PM–6:30 PM');
    expect(describeRoutine(null)).toBe('');
  });
});

describe('isSavedPlace', () => {
  it('accepts a saved place and rejects one missing what Google found', () => {
    expect(isSavedPlace(arc)).toBe(true);
    expect(isSavedPlace(grainger)).toBe(true);
    expect(isSavedPlace({ ...arc, found: null })).toBe(false);
    expect(isSavedPlace({ ...arc, routine: { days: [9], startMinutes: 0, endMinutes: 60 } })).toBe(
      false,
    );
  });
});
