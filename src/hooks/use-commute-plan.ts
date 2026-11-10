import { type CurrentPosition, useCurrentPosition } from '@/hooks/use-current-position';
import { useCommuteRoute } from '@/hooks/use-commute-route';
import { campusAddress } from '@/lib/google-routes';
import type { LatLng } from '@/lib/polyline';
import {
  arriveByTime,
  atMinutes,
  type ClassMeeting,
  type PlannerSettings,
  type UpcomingTrip,
} from '@/lib/schedule';

/** One trip to plan: which class, on which day, starting from where. */
export type TripTarget = {
  meeting: ClassMeeting;
  date: Date;
  origin: string | LatLng;
  /** Whether the trip starts from the phone's current location rather than home. */
  fromCurrentLocation: boolean;
};

/** Home as a starting point: the coordinates confirmed in Settings, else the typed address. */
export function homeOrigin(settings: PlannerSettings): string | LatLng {
  return settings.homePlace === null
    ? settings.homeAddress
    : { latitude: settings.homePlace.latitude, longitude: settings.homePlace.longitude };
}

/**
 * The trip the Day and Map tabs should show: from home to the first class in the morning, or
 * from where the phone is to the next class between classes (falling back to home if location
 * is off or not found yet).
 */
export function useTripTarget(
  trip: UpcomingTrip,
  settings: PlannerSettings,
): { target: TripTarget | null; position: CurrentPosition } {
  const position = useCurrentPosition(trip.kind === 'next-class');
  if (trip.kind === 'none') {
    return { target: null, position };
  }
  if (trip.kind === 'morning') {
    const [firstClass] = trip.classDay.classes;
    return {
      target:
        firstClass === undefined
          ? null
          : {
              meeting: firstClass,
              date: trip.classDay.date,
              origin: homeOrigin(settings),
              fromCurrentLocation: false,
            },
      position,
    };
  }
  const here = position.status === 'ready' ? position.coordinate : null;
  return {
    target: {
      meeting: trip.nextClass,
      date: trip.classDay.date,
      origin: here ?? homeOrigin(settings),
      fromCurrentLocation: here !== null,
    },
    position,
  };
}

/** The walking and bus routes for one trip, shared by the Day and Map tabs. */
export function useCommutePlan(target: TripTarget, settings: PlannerSettings) {
  const { meeting, date, origin } = target;
  const classStartsAt = atMinutes(date, meeting.startMinutes);
  const destination = campusAddress(meeting.building);

  const walk = useCommuteRoute({ origin, destination, mode: 'walk' });
  const bus = useCommuteRoute({
    origin,
    destination,
    mode: 'bus',
    arriveBy: arriveByTime(classStartsAt, settings.bufferMinutes),
  });

  return { meeting, classStartsAt, walk, bus };
}
