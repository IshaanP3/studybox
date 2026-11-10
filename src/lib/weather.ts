import { formatClockTime } from '@/lib/format';
import type { LatLng } from '@/lib/polyline';

/** One hour of the Open-Meteo forecast. */
export type WeatherHour = {
  start: Date;
  temperatureF: number;
  /** "Feels like", with wind chill. */
  feelsLikeF: number;
  /** Chance of rain or snow, 0–100. */
  precipitationChance: number;
  rainInches: number;
  /** How much snow falls; only whether it's above zero is used. */
  snowfall: number;
  /** WMO weather code, like 71 for light snow. */
  code: number;
};

export type WeatherKind = 'snow' | 'ice' | 'rain' | 'cold';

/** Bad weather during a trip, or null when it's fine to walk. */
export type TripWeather = {
  kind: WeatherKind;
  /** "Snow at 9 AM · feels like 18°F" */
  label: string;
  /** Extra minutes to leave earlier when walking. */
  extraWalkMinutes: number;
  /** "in snow", for "Walking takes 8 min longer in snow". */
  inWords: string;
};

/** Champaign-Urbana, for when home hasn't been confirmed yet. */
export const CAMPUS_CENTER: LatLng = { latitude: 40.1092, longitude: -88.2272 };
/** "Too cold to walk comfortably", chosen by Ishaan. */
export const COLD_FEELS_LIKE_F = 20;
/** A chance of rain or snow at least this high during the trip counts. */
export const LIKELY_PRECIPITATION = 50;
/** Walking is slower in rain, and slower still on snow or ice. */
export const EXTRA_WALK_MINUTES: Record<WeatherKind, number> = {
  snow: 8,
  ice: 8,
  rain: 3,
  cold: 0,
};
/** How long before class a trip's weather matters, when the walk time isn't known. */
const DEFAULT_TRIP_MINUTES = 45;
const MS_PER_HOUR = 60 * 60_000;
const MS_PER_MINUTE = 60_000;

// WMO weather codes, used by Open-Meteo.
const SNOW_CODES = new Set([71, 73, 75, 77, 85, 86]);
const ICE_CODES = new Set([56, 57, 66, 67]);
const RAIN_CODES = new Set([51, 53, 55, 61, 63, 65, 80, 81, 82, 95, 96, 99]);
const STORM_CODES = new Set([95, 96, 99]);

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';

/** The Open-Meteo request for the next 3 days, hour by hour, in °F and inches. */
export function forecastUrl(place: LatLng): string {
  const query = new URLSearchParams({
    latitude: place.latitude.toFixed(3),
    longitude: place.longitude.toFixed(3),
    hourly:
      'temperature_2m,apparent_temperature,precipitation_probability,rain,showers,snowfall,weather_code',
    temperature_unit: 'fahrenheit',
    precipitation_unit: 'inch',
    timeformat: 'unixtime',
    // Days start at local midnight, so "3 days" covers today through the day after tomorrow.
    timezone: 'auto',
    forecast_days: '3',
  });
  return `${FORECAST_URL}?${query.toString()}`;
}

type ForecastResponse = {
  hourly?: {
    time?: number[];
    temperature_2m?: (number | null)[];
    apparent_temperature?: (number | null)[];
    precipitation_probability?: (number | null)[];
    rain?: (number | null)[];
    showers?: (number | null)[];
    snowfall?: (number | null)[];
    weather_code?: (number | null)[];
  };
};

/** Reads Open-Meteo's answer; hours with missing temperatures are left out. */
export function parseForecast(data: ForecastResponse): WeatherHour[] {
  const hourly = data.hourly;
  if (hourly?.time === undefined) {
    throw new Error("The weather forecast didn't come back in the expected shape.");
  }
  return hourly.time.flatMap((seconds, index) => {
    const temperatureF = hourly.temperature_2m?.[index];
    const feelsLikeF = hourly.apparent_temperature?.[index];
    if (temperatureF == null || feelsLikeF == null) {
      return [];
    }
    return [
      {
        start: new Date(seconds * 1000),
        temperatureF,
        feelsLikeF,
        precipitationChance: hourly.precipitation_probability?.[index] ?? 0,
        rainInches: (hourly.rain?.[index] ?? 0) + (hourly.showers?.[index] ?? 0),
        snowfall: hourly.snowfall?.[index] ?? 0,
        code: hourly.weather_code?.[index] ?? 0,
      },
    ];
  });
}

/** Forecasts change slowly; the Day tab and reminders share one per half hour. */
const FORECAST_CACHE_MS = 30 * MS_PER_MINUTE;
const forecastCache = new Map<string, { at: number; forecast: Promise<WeatherHour[]> }>();

/** The forecast for a place, fetched at most every half hour. */
export function cachedForecast(place: LatLng, now = Date.now()): Promise<WeatherHour[]> {
  const key = `${place.latitude.toFixed(2)},${place.longitude.toFixed(2)}`;
  const cached = forecastCache.get(key);
  if (cached !== undefined && now - cached.at < FORECAST_CACHE_MS) {
    return cached.forecast;
  }
  const forecast = fetchForecast(place);
  forecastCache.set(key, { at: now, forecast });
  forecast.catch(() => forecastCache.delete(key));
  return forecast;
}

export async function fetchForecast(place: LatLng): Promise<WeatherHour[]> {
  let response: Response;
  try {
    response = await fetch(forecastUrl(place));
  } catch {
    throw new Error("Couldn't reach the weather service.");
  }
  if (!response.ok) {
    throw new Error(`The weather service returned status ${response.status}.`);
  }
  return parseForecast((await response.json()) as ForecastResponse);
}

/** What kind of bad weather one hour has, worst first, or null. */
function hourKind(hour: WeatherHour): Exclude<WeatherKind, 'cold'> | null {
  const likely = hour.precipitationChance >= LIKELY_PRECIPITATION;
  if (ICE_CODES.has(hour.code)) {
    return 'ice';
  }
  if (SNOW_CODES.has(hour.code) || hour.snowfall > 0) {
    return 'snow';
  }
  if (RAIN_CODES.has(hour.code) || hour.rainInches > 0 || likely) {
    // A likely chance without rain falling yet is snow when it's freezing.
    return !RAIN_CODES.has(hour.code) && hour.rainInches === 0 && hour.temperatureF <= 32
      ? 'snow'
      : 'rain';
  }
  return null;
}

const KIND_ORDER: WeatherKind[] = ['ice', 'snow', 'rain', 'cold'];
const KIND_WORDS: Record<WeatherKind, { label: string; inWords: string }> = {
  ice: { label: 'Freezing rain', inWords: 'on ice' },
  snow: { label: 'Snow', inWords: 'in snow' },
  rain: { label: 'Rain', inWords: 'in the rain' },
  cold: { label: 'Bitter cold', inWords: 'in the cold' },
};

/** "9 AM" */
function hourLabel(date: Date): string {
  return formatClockTime(date).replace(':00', '');
}

/**
 * The bad weather during a trip that ends at `arriveBy` and takes `tripMinutes`, or null when
 * it's fine to walk. Rain, snow, or ice counts when it's in the forecast or at least 50%
 * likely; cold counts when it feels like 20°F or colder.
 */
export function weatherForTrip(
  forecast: WeatherHour[],
  arriveBy: Date,
  tripMinutes: number | null,
): TripWeather | null {
  const start = arriveBy.getTime() - (tripMinutes ?? DEFAULT_TRIP_MINUTES) * MS_PER_MINUTE;
  const hours = forecast.filter(
    (hour) =>
      hour.start.getTime() < arriveBy.getTime() && hour.start.getTime() + MS_PER_HOUR > start,
  );
  if (hours.length === 0) {
    return null;
  }
  const coldest = Math.round(Math.min(...hours.map((hour) => hour.feelsLikeF)));
  const kinds = hours.map((hour) => ({ hour, kind: hourKind(hour) }));
  const worst = KIND_ORDER.find(
    (kind) =>
      kinds.some((entry) => entry.kind === kind) ||
      (kind === 'cold' && coldest <= COLD_FEELS_LIKE_F),
  );
  if (worst === undefined) {
    return null;
  }
  const when = kinds.find((entry) => entry.kind === worst)?.hour ?? hours[0];
  const storm = worst === 'rain' && hours.some((hour) => STORM_CODES.has(hour.code));
  const name = storm ? 'Thunderstorms' : KIND_WORDS[worst].label;
  const chance =
    worst === 'rain' || worst === 'snow' ? ` (${Math.round(when.precipitationChance)}%)` : '';
  const feels = coldest <= 32 || worst === 'cold' ? ` · feels like ${coldest}°F` : '';
  return {
    kind: worst,
    label: `${name}${chance} at ${hourLabel(when.start)}${feels}`,
    extraWalkMinutes: EXTRA_WALK_MINUTES[worst],
    inWords: KIND_WORDS[worst].inWords,
  };
}
