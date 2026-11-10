import { useCurrentPosition } from '@/hooks/use-current-position';
import { type LiveQuery, useLiveQuery } from '@/hooks/use-live-query';
import {
  cachedHours,
  type DayMenu,
  DINING_HALLS,
  fetchMenu,
  type MealPeriod,
  mealsOn,
  type MenuRow,
} from '@/lib/dining';
import type { LatLng } from '@/lib/polyline';
import { dayKey } from '@/lib/prep-time';
import { addDays, startOfDay } from '@/lib/schedule';
import { usePlanner } from '@/state/planner-context';

/** Hours are checked again this often while dining is on screen. */
const HOURS_REFRESH_MS = 30 * 60_000;

/** Where "closest" is measured from: the phone, else confirmed home, else nowhere. */
export type DiningOrigin =
  { from: 'loading' } | { from: 'you' | 'home'; coordinate: LatLng } | { from: 'none' };

export function useDiningOrigin(): DiningOrigin {
  const position = useCurrentPosition(true);
  const { state } = usePlanner();
  if (position.status === 'loading') {
    return { from: 'loading' };
  }
  if (position.status === 'ready') {
    return { from: 'you', coordinate: position.coordinate };
  }
  const home = state.status === 'ready' ? state.settings.homePlace : null;
  return home === null
    ? { from: 'none' }
    : { from: 'home', coordinate: { latitude: home.latitude, longitude: home.longitude } };
}

/** The week's meal times at every hall. `refreshKey` changes to look them up again. */
export function useDiningHours(refreshKey = 0): LiveQuery<MealPeriod[]> {
  return useLiveQuery(`dining-hours-${refreshKey}`, () => cachedHours(), HOURS_REFRESH_MS);
}

/** Favorites look a week ahead. */
const FAVORITES_DAYS_AHEAD = 7;

/**
 * Every hall's menu for each day this week it serves meals, for finding your favorites. Only
 * looked up while `enabled` (once something is starred); a day that fails to load is skipped.
 */
export function useWeekMenus(periods: MealPeriod[], now: Date, enabled: boolean, refreshKey = 0) {
  const today = startOfDay(now);
  const days = Array.from({ length: FAVORITES_DAYS_AHEAD }, (_, index) => addDays(today, index));
  const wanted = DINING_HALLS.flatMap((hall) =>
    days
      .filter((day) => mealsOn(periods, hall.id, day).length > 0)
      .map((day) => ({ hallId: hall.id, day })),
  );
  return useLiveQuery(
    enabled && wanted.length > 0
      ? `dining-week-${dayKey(today)}-${wanted.length}-${refreshKey}`
      : null,
    () =>
      Promise.all(
        wanted.map(async ({ hallId, day }): Promise<DayMenu> => ({
          hallId,
          day,
          rows: await fetchMenu(hallId, day).catch((): MenuRow[] => []),
        })),
      ),
    HOURS_REFRESH_MS,
  );
}
