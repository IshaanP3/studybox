import {
  CAMPUS_CENTER,
  forecastUrl,
  parseForecast,
  type WeatherHour,
  weatherForTrip,
} from '@/lib/weather';

// Monday, October 26, 2026; class at 10:00, so a 30-minute walk is 9:25 to 9:55.
const at = (hours: number, minutes = 0) => new Date(2026, 9, 26, hours, minutes);
const arriveBy = at(9, 55);

function hour(start: Date, extra: Partial<WeatherHour> = {}): WeatherHour {
  return {
    start,
    temperatureF: 50,
    feelsLikeF: 48,
    precipitationChance: 0,
    rainInches: 0,
    snowfall: 0,
    code: 0,
    ...extra,
  };
}

/** A calm day with one hour (9 AM) changed. */
const dayWith = (nineAm: Partial<WeatherHour>) =>
  [7, 8, 9, 10, 11, 14].map((h) => hour(at(h), h === 9 ? nineAm : {}));

describe('weatherForTrip', () => {
  it('says nothing on a calm day', () => {
    expect(weatherForTrip(dayWith({}), arriveBy, 30)).toBeNull();
  });

  it('flags snow, with how cold it feels, and adds 8 minutes', () => {
    expect(
      weatherForTrip(
        dayWith({
          code: 71,
          snowfall: 0.4,
          precipitationChance: 80,
          temperatureF: 28,
          feelsLikeF: 18,
        }),
        arriveBy,
        30,
      ),
    ).toEqual({
      kind: 'snow',
      label: 'Snow (80%) at 9 AM · feels like 18°F',
      extraWalkMinutes: 8,
      inWords: 'in snow',
    });
  });

  it('counts a 50% or higher chance of rain, and adds 3 minutes', () => {
    expect(
      weatherForTrip(dayWith({ code: 3, precipitationChance: 70 }), arriveBy, 30),
    ).toMatchObject({ kind: 'rain', label: 'Rain (70%) at 9 AM', extraWalkMinutes: 3 });
  });

  it('reads a likely chance below freezing as snow', () => {
    expect(
      weatherForTrip(
        dayWith({ code: 3, precipitationChance: 60, temperatureF: 30, feelsLikeF: 24 }),
        arriveBy,
        30,
      )?.kind,
    ).toBe('snow');
  });

  it('puts freezing rain first, and names thunderstorms', () => {
    expect(
      weatherForTrip(dayWith({ code: 66, temperatureF: 31, feelsLikeF: 25 }), arriveBy, 30),
    ).toMatchObject({ kind: 'ice', label: 'Freezing rain at 9 AM · feels like 25°F' });
    expect(
      weatherForTrip(dayWith({ code: 95, precipitationChance: 60 }), arriveBy, 30)?.label,
    ).toBe('Thunderstorms (60%) at 9 AM');
  });

  it('flags feeling 20°F or colder, without adding time', () => {
    expect(weatherForTrip(dayWith({ feelsLikeF: 12, temperatureF: 22 }), arriveBy, 30)).toEqual({
      kind: 'cold',
      label: 'Bitter cold at 9 AM · feels like 12°F',
      extraWalkMinutes: 0,
      inWords: 'in the cold',
    });
    expect(weatherForTrip(dayWith({ feelsLikeF: 25 }), arriveBy, 30)).toBeNull();
  });

  it('only looks at the hours of the trip', () => {
    const snowyAfternoon = [7, 8, 9, 14].map((h) =>
      hour(at(h), h === 14 ? { code: 73, snowfall: 1 } : {}),
    );
    expect(weatherForTrip(snowyAfternoon, arriveBy, 30)).toBeNull();
  });
});

describe('parseForecast', () => {
  it("reads Open-Meteo's hourly answer and skips hours with no temperature", () => {
    const nineAm = at(9).getTime() / 1000;
    const forecast = parseForecast({
      hourly: {
        time: [nineAm, nineAm + 3600],
        temperature_2m: [30.5, null],
        apparent_temperature: [21.2, null],
        precipitation_probability: [80, 10],
        rain: [0, 0],
        showers: [0.01, 0],
        snowfall: [0.5, 0],
        weather_code: [71, 3],
      },
    });
    expect(forecast).toEqual([
      {
        start: at(9),
        temperatureF: 30.5,
        feelsLikeF: 21.2,
        precipitationChance: 80,
        rainInches: 0.01,
        snowfall: 0.5,
        code: 71,
      },
    ]);
  });

  it('refuses an answer without hours', () => {
    expect(() => parseForecast({})).toThrow('expected shape');
  });
});

describe('forecastUrl', () => {
  it('asks Open-Meteo over HTTPS for hourly weather in °F and local days', () => {
    const url = new URL(forecastUrl(CAMPUS_CENTER));
    expect(url.protocol).toBe('https:');
    expect(url.searchParams.get('temperature_unit')).toBe('fahrenheit');
    expect(url.searchParams.get('timezone')).toBe('auto');
    expect(url.searchParams.get('hourly')).toContain('apparent_temperature');
  });
});
