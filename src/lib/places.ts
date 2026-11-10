import { formatDays, formatMinutesOfDay } from '@/lib/format';
import type { FoundPlace } from '@/lib/google-places';
import { type ClassMeeting, isValidMinutesOfDay } from '@/lib/schedule';

/** A weekly visit to a place, planned like a class: "ARC, M W F 5:00–6:30 PM". */
export type PlaceRoutine = { days: number[]; startMinutes: number; endMinutes: number };

/** A place you go besides class, like the ARC, Grainger, or your dining hall. */
export type SavedPlace = {
  id: string;
  name: string;
  /** What Google found for it, so trips go to the right spot. */
  found: FoundPlace;
  routine: PlaceRoutine | null;
};

/** Campus places students go most, offered as one-tap suggestions in Settings. */
export const PLACE_SUGGESTIONS: { name: string; query: string }[] = [
  { name: 'ARC', query: 'Activities and Recreation Center, Champaign' },
  { name: 'CRCE', query: 'Campus Recreation Center East, Urbana' },
  { name: 'Grainger Library', query: 'Grainger Engineering Library, Urbana' },
  { name: 'Main Library', query: 'Main Library, University of Illinois Urbana-Champaign' },
  { name: 'Illini Union', query: 'Illini Union, Urbana' },
  { name: 'ISR Dining', query: 'Illinois Street Residence Hall dining, Urbana' },
  { name: 'PAR Dining', query: 'Pennsylvania Avenue Residence Halls dining, Urbana' },
  { name: 'FAR Dining', query: 'Florida Avenue Residence Halls dining, Urbana' },
  { name: 'LAR Dining', query: 'Lincoln Avenue Residence Hall dining, Urbana' },
  { name: 'Ikenberry Dining', query: 'Ikenberry Dining Center, Champaign' },
];

function isFoundPlace(value: unknown): value is FoundPlace {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const place = value as Record<string, unknown>;
  return (
    typeof place.formattedAddress === 'string' &&
    typeof place.latitude === 'number' &&
    typeof place.longitude === 'number'
  );
}

function isRoutine(value: unknown): value is PlaceRoutine {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const routine = value as Record<string, unknown>;
  return (
    Array.isArray(routine.days) &&
    routine.days.every((day) => Number.isInteger(day) && day >= 0 && day <= 6) &&
    typeof routine.startMinutes === 'number' &&
    isValidMinutesOfDay(routine.startMinutes) &&
    typeof routine.endMinutes === 'number' &&
    isValidMinutesOfDay(routine.endMinutes)
  );
}

export function isSavedPlace(value: unknown): value is SavedPlace {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const place = value as Record<string, unknown>;
  return (
    typeof place.id === 'string' &&
    typeof place.name === 'string' &&
    isFoundPlace(place.found) &&
    (place.routine === null || isRoutine(place.routine))
  );
}

/** Where trips to a place go: the address Google found, which routes reliably. */
export function placeDestination(place: SavedPlace): string {
  return place.found.formattedAddress;
}

/**
 * Places with a routine, as weekly "classes", so the Day tab, timeline, leave reminders,
 * morning briefing, and homework planner all plan around them.
 */
export function visitMeetings(places: SavedPlace[]): ClassMeeting[] {
  return places.flatMap((place) =>
    place.routine === null || place.routine.days.length === 0
      ? []
      : [
          {
            id: `visit-${place.id}`,
            name: place.name,
            building: placeDestination(place),
            ...place.routine,
          },
        ],
  );
}

/** Everything you travel to each week: classes plus regular visits. */
export function tripMeetings(classes: ClassMeeting[], places: SavedPlace[]): ClassMeeting[] {
  return [...classes, ...visitMeetings(places)];
}

/** "M W F 5:00 PM–6:30 PM", or "" with no routine. */
export function describeRoutine(routine: PlaceRoutine | null): string {
  if (routine === null || routine.days.length === 0) {
    return '';
  }
  return `${formatDays(routine.days)} ${formatMinutesOfDay(routine.startMinutes)}–${formatMinutesOfDay(routine.endMinutes)}`;
}
