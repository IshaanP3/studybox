import { useEffect, useEffectEvent, useRef } from 'react';
import { AppState } from 'react-native';

import { homeOrigin } from '@/hooks/use-commute-plan';
import { weatherPlace } from '@/hooks/use-weather';
import { shownLeaveAt } from '@/lib/commute';
import {
  bedtimeReminder,
  capReminders,
  eveningHeadsUp,
  type FirstTrip,
  morningBriefing,
  nextEveningAt,
} from '@/lib/day-summaries';
import {
  cachedHours,
  type DayMenu,
  DINING_HALLS,
  favoritesAlert,
  favoritesOnDay,
  fetchMenu,
  findFavorites,
  type MealPeriod,
  mealsOn,
} from '@/lib/dining';
import { type CommuteRoute, fetchCommuteRoute } from '@/lib/google-routes';
import {
  chooseBusOption,
  type LeaveReminder,
  legRouteRequest,
  remindersForLeg,
  type TripLeg,
  upcomingLegs,
} from '@/lib/leave-reminders';
import {
  cancelLeaveReminders,
  replaceLeaveReminders,
  requestNotificationAccess,
} from '@/lib/notifications';
import { tripMeetings } from '@/lib/places';
import { prepTimeToUse } from '@/lib/prep-time';
import {
  addDays,
  arriveByTime,
  atMinutes,
  chooseTrip,
  type ClassMeeting,
  classDayOn,
  type DatedEvent,
  type PlannerSettings,
  startOfDay,
  type TravelMode,
} from '@/lib/schedule';
import type { Semester } from '@/lib/semester';
import { examEvents, type TodoItem } from '@/lib/todos';
import { cachedForecast, type TripWeather, type WeatherHour, weatherForTrip } from '@/lib/weather';
import { useFavorites } from '@/state/favorites-context';
import { useMornings } from '@/state/morning-context';
import { usePlanner } from '@/state/planner-context';
import { useTodos } from '@/state/todo-context';

const GOOGLE_MAPS_API_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ?? '';
/** While the app is open, reminders are re-planned this often so bus choices stay current. */
const RESCHEDULE_MS = 15 * 60_000;
const MS_PER_MINUTE = 60_000;

type PlannedTrip = { mode: TravelMode; route: CommuteRoute; weather: TripWeather | null };

/** How to make one trip: by bus when that's the chosen way and a bus helps, else walking. */
async function planTrip(
  leg: TripLeg,
  settings: PlannerSettings,
  now: Date,
  forecast: WeatherHour[] | null,
): Promise<PlannedTrip> {
  const { bufferMinutes } = settings;
  const weatherFor = (tripMinutes: number) =>
    forecast === null
      ? null
      : weatherForTrip(forecast, arriveByTime(leg.classStartsAt, bufferMinutes), tripMinutes);
  if (settings.travelMode === 'bus') {
    const route = await fetchCommuteRoute(
      legRouteRequest(leg, 'bus', bufferMinutes),
      GOOGLE_MAPS_API_KEY,
    );
    const bus = chooseBusOption(route, now, arriveByTime(leg.classStartsAt, bufferMinutes));
    if (bus !== null) {
      return { mode: 'bus', route: bus, weather: weatherFor(bus.minutes) };
    }
  }
  const walk = await fetchCommuteRoute(
    legRouteRequest(leg, 'walk', bufferMinutes),
    GOOGLE_MAPS_API_KEY,
  );
  return { mode: 'walk', route: walk, weather: weatherFor(walk.minutes) };
}

function hasHome(settings: PlannerSettings): boolean {
  return settings.homePlace !== null || settings.homeAddress.trim() !== '';
}

/** Every leave reminder for the rest of the next class day; a trip Google can't plan is skipped. */
export async function planLeaveReminders(
  classes: ClassMeeting[],
  exams: DatedEvent[],
  settings: PlannerSettings,
  now: Date,
  forecast: WeatherHour[] | null,
  semester?: Semester,
): Promise<LeaveReminder[]> {
  // With semester dates, a day off has no class trip, so no leave reminders.
  const trip = chooseTrip(classes, now, exams, semester);
  if (trip.kind === 'none' || GOOGLE_MAPS_API_KEY === '') {
    return [];
  }
  const legs = upcomingLegs(trip.classDay, homeOrigin(settings), now).filter(
    (leg) => leg.from === 'class' || hasHome(settings),
  );
  const reminders: LeaveReminder[] = [];
  for (const leg of legs) {
    try {
      const { mode, route, weather } = await planTrip(leg, settings, now, forecast);
      reminders.push(...remindersForLeg(leg, mode, route, settings.bufferMinutes, now, weather));
    } catch {
      // No route for this trip (offline, or the demo key's daily limit); the others still count.
    }
  }
  return reminders;
}

/**
 * A day's first trip from home: when that class starts, and when to wake up and leave for it.
 * Null when there's no class that day.
 */
export async function planFirstTrip({
  classes,
  exams,
  settings,
  prepMinutes,
  day,
  now,
  forecast,
  semester,
}: {
  classes: ClassMeeting[];
  exams: DatedEvent[];
  settings: PlannerSettings;
  prepMinutes: number;
  day: Date;
  now: Date;
  forecast: WeatherHour[] | null;
  semester?: Semester;
}): Promise<FirstTrip | null> {
  const [first] = classDayOn(day, classes, exams, semester).classes;
  if (first === undefined) {
    return null;
  }
  const startsAt = atMinutes(day, first.startMinutes);
  const unplanned: FirstTrip = {
    className: first.name,
    startsAt,
    wakeAt: null,
    leaveAt: null,
    weather: null,
  };
  if (first.building.trim() === '' || !hasHome(settings) || GOOGLE_MAPS_API_KEY === '') {
    return unplanned;
  }
  const leg: TripLeg = {
    meeting: first,
    classStartsAt: startsAt,
    origin: homeOrigin(settings),
    from: 'home',
  };
  try {
    const { mode, route, weather } = await planTrip(leg, settings, now, forecast);
    const leaveAt = shownLeaveAt({
      mode,
      route,
      classStartsAt: startsAt,
      bufferMinutes: settings.bufferMinutes,
      extraWalkMinutes: mode === 'walk' ? (weather?.extraWalkMinutes ?? 0) : 0,
      leaveNowIfLate: false,
      now,
    });
    return {
      ...unplanned,
      leaveAt,
      wakeAt: leaveAt === null ? null : new Date(leaveAt.getTime() - prepMinutes * MS_PER_MINUTE),
      weather,
    };
  } catch {
    return unplanned; // Still worth a heads-up about the class, just without times.
  }
}

/** Starred dishes on `day`'s menus at every hall; none when nothing is starred or menus fail. */
async function favoritesServedOn(favorites: string[], day: Date, now: Date): Promise<string[]> {
  if (favorites.length === 0) {
    return [];
  }
  const periods: MealPeriod[] = await cachedHours().catch(() => []);
  const menus = await Promise.all(
    DINING_HALLS.filter((hall) => mealsOn(periods, hall.id, day).length > 0).map(
      async (hall): Promise<DayMenu> => ({
        hallId: hall.id,
        day: startOfDay(day),
        rows: await fetchMenu(hall.id, day).catch(() => []),
      }),
    ),
  );
  return favoritesOnDay(findFavorites(menus, periods, favorites, now), day);
}

/**
 * Keeps the leave reminders ("leave in 10 min", "leave now"), the evening heads-up, and the
 * morning briefing scheduled: when the app opens, when it comes back to the front, when classes, to-dos, or
 * settings change, and every 15 minutes while it's open. Each has its own switch in Settings.
 */
export function useLeaveReminders(): void {
  const { state } = usePlanner();
  const { state: todoState } = useTodos();
  const { logs } = useMornings();
  const { favorites } = useFavorites();
  const running = useRef(false);
  const ready = state.status === 'ready' ? state : null;
  const todos: TodoItem[] = todoState.status === 'ready' ? todoState.todos : [];
  const exams = examEvents(todos);
  const prepMinutes =
    ready === null ? null : prepTimeToUse(ready.settings.prepMinutes, logs ?? []).minutes;
  const planKey =
    ready === null
      ? null
      : JSON.stringify([
          ready.classes,
          ready.places,
          exams.map((exam) => [exam.id, exam.start, exam.building]),
          todos.map((todo) => [todo.id, todo.dueAt, todo.done, todo.dismissed]),
          prepMinutes,
          ready.settings,
          favorites,
        ]);

  const sync = useEffectEvent(async () => {
    if (ready === null || prepMinutes === null || running.current) {
      return;
    }
    const { settings, semester } = ready;
    const classes = tripMeetings(ready.classes, ready.places);
    running.current = true;
    try {
      if (
        !settings.leaveReminders &&
        !settings.eveningHeadsUp &&
        !settings.morningBriefing &&
        !settings.bedtimeReminder
      ) {
        await cancelLeaveReminders();
        return;
      }
      if ((await requestNotificationAccess()) !== 'granted') {
        return;
      }
      const now = new Date();
      // Without the forecast, notifications still go out, just without the weather.
      const forecast = await cachedForecast(weatherPlace(settings)).catch(() => null);
      const reminders = settings.leaveReminders
        ? await planLeaveReminders(classes, exams, settings, now, forecast, semester)
        : [];
      // Each day's first trip is planned once, even when both summaries need it.
      const trips = new Map<number, Promise<FirstTrip | null>>();
      const firstTrip = (day: Date) => {
        const key = startOfDay(day).getTime();
        const trip =
          trips.get(key) ??
          planFirstTrip({ classes, exams, settings, prepMinutes, day, now, forecast, semester });
        trips.set(key, trip);
        return trip;
      };
      if (settings.eveningHeadsUp) {
        const eveningAt = nextEveningAt(now, settings.eveningMinutes);
        const trip = await firstTrip(addDays(startOfDay(eveningAt), 1));
        const evening = eveningHeadsUp({ eveningAt, todos, trip });
        if (evening !== null) {
          reminders.push(evening);
        }
      }
      if (settings.morningBriefing) {
        // This morning's, if it's still ahead, and tomorrow's, with any favorites on the menus.
        for (const day of [now, addDays(now, 1)]) {
          const trip = await firstTrip(day);
          const dishes = await favoritesServedOn(favorites ?? [], day, now);
          const briefing =
            trip === null ? null : morningBriefing({ todos, trip, favorites: dishes });
          // Without a class that morning, favorites get their own alert at 9 AM.
          const alert = briefing ?? favoritesAlert(dishes, day);
          if (alert !== null && alert.at > now) {
            reminders.push(alert);
          }
        }
      }
      if (settings.bedtimeReminder) {
        // Tonight's, for tomorrow's wake-up (today's own bedtime has passed by the time it matters).
        for (const day of [now, addDays(now, 1)]) {
          const bedtime = bedtimeReminder({
            trip: await firstTrip(day),
            sleepMinutes: settings.sleepMinutes,
            now,
          });
          if (bedtime !== null) {
            reminders.push(bedtime);
          }
        }
      }
      await replaceLeaveReminders(capReminders(reminders));
    } finally {
      running.current = false;
    }
  });

  useEffect(() => {
    if (planKey === null) {
      return;
    }
    const runSync = () => {
      sync().catch(() => undefined);
    };
    const first = setTimeout(runSync, 0);
    const timer = setInterval(runSync, RESCHEDULE_MS);
    const subscription = AppState.addEventListener('change', (appState) => {
      if (appState === 'active') {
        runSync();
      }
    });
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      subscription.remove();
    };
  }, [planKey]);
}
