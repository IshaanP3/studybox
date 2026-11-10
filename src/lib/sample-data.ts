import type { DiningDollars } from '@/lib/dining-dollars';
import { DEFAULT_HALL_INFO, type HallInfo } from '@/lib/hall-info';
import { dayKey } from '@/lib/prep-time';
import {
  addDays,
  atMinutes,
  type ClassMeeting,
  DEFAULT_SETTINGS,
  type PlannerSettings,
  startOfDay,
} from '@/lib/schedule';
import type { SavedPlace } from '@/lib/places';
import type { TodoItem } from '@/lib/todos';

/** A sample student's week, so someone trying the app sees every screen with real-looking data. */
export type SampleWeek = {
  classes: ClassMeeting[];
  settings: PlannerSettings;
  todos: TodoItem[];
  places: SavedPlace[];
};

/** Saved places: the ARC on a Tuesday and Thursday routine, and Grainger for go-now trips. */
const SAMPLE_PLACES: SavedPlace[] = [
  {
    id: 'sample-arc',
    name: 'ARC',
    found: {
      formattedAddress: '201 E Peabody Dr, Champaign, IL 61820',
      latitude: 40.1015,
      longitude: -88.2363,
    },
    routine: { days: [2, 4], startMinutes: 17 * 60, endMinutes: 18 * 60 },
  },
  {
    id: 'sample-grainger',
    name: 'Grainger Library',
    found: {
      formattedAddress: '1301 W Springfield Ave, Urbana, IL 61801',
      latitude: 40.1125,
      longitude: -88.2269,
    },
    routine: null,
  },
];

const hour = (hours: number, minutes = 0) => hours * 60 + minutes;

/** Real campus buildings, so the walks and buses are planned for real. */
const SAMPLE_CLASSES: ClassMeeting[] = [
  {
    id: 'sample-cs124',
    name: 'CS 124 Lecture',
    building: 'Foellinger Auditorium',
    days: [1, 3, 5],
    startMinutes: hour(10),
    endMinutes: hour(10, 50),
  },
  {
    id: 'sample-math241',
    name: 'MATH 241 Lecture',
    building: 'Altgeld Hall',
    days: [2, 4],
    startMinutes: hour(11),
    endMinutes: hour(12, 15),
  },
  {
    id: 'sample-rhet105',
    name: 'RHET 105',
    building: 'English Building',
    days: [1, 3, 5],
    startMinutes: hour(13),
    endMinutes: hour(13, 50),
  },
  {
    id: 'sample-chem102',
    name: 'CHEM 102 Lab',
    building: 'Noyes Laboratory',
    days: [3],
    startMinutes: hour(15),
    endMinutes: hour(16, 50),
  },
];

/**
 * The sample week, with due dates counted from `now` so there's always work coming up: homework
 * over the next few days, a midterm in 5 days, and one finished MP with its time logged.
 */
export function sampleWeek(now: Date): SampleWeek {
  const dueIn = (days: number, minutes = hour(23, 59)) =>
    atMinutes(addDays(now, days), minutes).toISOString();
  const createdAt = addDays(now, -7).toISOString();
  const task = (
    id: string,
    title: string,
    course: string,
    days: number,
    workKind: TodoItem['workKind'],
    guessMinutes: number,
  ): TodoItem => ({
    id,
    title,
    course,
    dueAt: dueIn(days),
    done: false,
    createdAt,
    source: 'canvas',
    workKind,
    guessMinutes,
  });

  return {
    classes: SAMPLE_CLASSES,
    places: SAMPLE_PLACES,
    settings: {
      ...DEFAULT_SETTINGS,
      homeAddress: 'Illinois Street Residence Hall',
      homePlace: {
        formattedAddress: '1010 W Illinois St, Urbana, IL 61801',
        latitude: 40.1108,
        longitude: -88.2219,
      },
      prepMinutes: 40,
      bufferMinutes: 5,
      travelMode: 'walk',
    },
    todos: [
      task('sample-hw9', 'HW 9: Double Integrals', 'MATH 241', 1, 'homework', 90),
      task('sample-mp4', 'MP4: Wordle', 'CS 124', 2, 'mp', 180),
      task('sample-reading', 'Reading Response 5', 'RHET 105', 3, 'reading', 45),
      task('sample-lab', 'Lab Report 6', 'CHEM 102', 4, 'lab', 120),
      {
        id: 'sample-midterm',
        title: 'Midterm 2',
        course: 'CS 124',
        dueAt: dueIn(5, hour(19)),
        endsAt: dueIn(5, hour(21)),
        kind: 'exam',
        location: 'Foellinger Auditorium',
        done: false,
        createdAt,
        source: 'canvas',
        workKind: 'exam',
        guessMinutes: 300,
      },
      {
        id: 'sample-mp3',
        title: 'MP3: Hangman',
        course: 'CS 124',
        dueAt: dueIn(-3),
        done: true,
        createdAt,
        source: 'canvas',
        workKind: 'mp',
        guessMinutes: 180,
        minutesTaken: 150,
      },
    ],
  };
}

/** A made-up Dining Dollars balance with a few purchases, so the Dorm tab's card is filled. */
export function sampleDiningDollars(now: Date): DiningDollars {
  const daysAgo = (days: number, hour: number) => {
    const at = addDays(startOfDay(now), -days);
    at.setHours(hour);
    return at.toISOString();
  };
  return {
    startCents: 260_00,
    semesterEnd: dayKey(addDays(startOfDay(now), 42)),
    purchases: [
      { id: 'sample-1', at: daysAgo(5, 10), cents: 6_50, place: 'Caffeinator' },
      { id: 'sample-2', at: daysAgo(3, 13), cents: 11_25, place: 'Illini Union' },
      { id: 'sample-3', at: daysAgo(1, 15), cents: 4_75, place: 'Caffeinator' },
    ],
  };
}

/** Made-up pickup and quiet hours, so the hall card is complete in sample mode. */
export const SAMPLE_HALL_INFO: HallInfo = {
  ...DEFAULT_HALL_INFO,
  pickupHours: { days: [1, 2, 3, 4, 5], startMinutes: 10 * 60, endMinutes: 18 * 60 },
  quietHours: { days: [0, 1, 2, 3, 4, 5, 6], startMinutes: 22 * 60, endMinutes: 8 * 60 },
  notes: 'Bring your i-card to pick up packages.',
};
