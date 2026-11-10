import { useLiveQuery } from '@/hooks/use-live-query';
import type { PlannerSettings } from '@/lib/schedule';
import { CAMPUS_CENTER, cachedForecast, type WeatherHour } from '@/lib/weather';

/** Re-checked this often while a screen shows it. */
const WEATHER_REFRESH_MS = 30 * 60_000;

/** Where to get the weather for: home once it's confirmed, else the middle of campus. */
export function weatherPlace(settings: PlannerSettings) {
  return settings.homePlace === null
    ? CAMPUS_CENTER
    : { latitude: settings.homePlace.latitude, longitude: settings.homePlace.longitude };
}

/** The hourly forecast, or null while it loads or if it can't be reached. */
export function useForecast(settings: PlannerSettings): WeatherHour[] | null {
  const place = weatherPlace(settings);
  const forecast = useLiveQuery(
    `weather-${place.latitude.toFixed(2)},${place.longitude.toFixed(2)}`,
    () => cachedForecast(place),
    WEATHER_REFRESH_MS,
  );
  return forecast.status === 'ready' ? forecast.data : null;
}
