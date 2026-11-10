import { formatClockTime, relativeDayName } from '@/lib/format';
import type { LeaveReminder } from '@/lib/leave-reminders';
import { distanceMeters } from '@/lib/mtd';
import type { LatLng } from '@/lib/polyline';
import { dayKey } from '@/lib/prep-time';
import { atMinutes, startOfDay } from '@/lib/schedule';

/** University Housing's dining menus page, which also carries the week's hours. */
const HOURS_URL = 'https://web.housing.illinois.edu/diningmenus';
/** The menu lookup that page itself uses: one hall, one day, every meal. */
const MENU_URL = 'https://web.housing.illinois.edu/DiningMenus/api/DiningMenu/GetOption/';

/** A residence dining hall, with the ID University Housing uses for it. */
export type DiningHall = { id: number; name: string; fullName: string; location: LatLng };

export const DINING_HALLS: DiningHall[] = [
  {
    id: 1,
    name: 'Ikenberry',
    fullName: 'Ikenberry Dining Center',
    location: { latitude: 40.10364, longitude: -88.23522 },
  },
  {
    id: 2,
    name: 'PAR',
    fullName: 'PAR Dining Hall',
    location: { latitude: 40.09982, longitude: -88.22031 },
  },
  {
    id: 3,
    name: 'ISR',
    fullName: 'ISR Dining Center',
    location: { latitude: 40.10975, longitude: -88.22128 },
  },
  {
    id: 5,
    name: 'Lincoln/Allen',
    fullName: 'Lincoln/Allen Dining Hall',
    location: { latitude: 40.1041, longitude: -88.22038 },
  },
];

/** One meal a hall serves on one day: "Lunch, 10:30 AM–2:00 PM". */
export type MealPeriod = { hallId: number; name: string; startsAt: Date; endsAt: Date };

/** One dish as the menu lists it, one row per meal, station, and course. */
export type MenuRow = {
  Meal: string;
  ServingUnit: string | null;
  Course: string;
  CourseSort: number;
  FormalName: string;
  Traits: string | null;
};

export type MenuItem = {
  name: string;
  /** Who it suits: "Vegan", "Halal", and so on. */
  diets: string[];
  /** Everything else the menu flags: allergens, pork, alcohol. */
  contains: string[];
};
export type MenuCourse = { name: string; items: MenuItem[] };
/** A counter in the hall, like "Grillworks", with its courses in menu order. */
export type MenuStation = { name: string; courses: MenuCourse[] };

const DIETS = new Set(['Vegan', 'Vegetarian', 'Halal', 'Kosher', 'Jain', 'Sustainable Seafood']);

/** "7:00" or "16:30" on that day. */
function atClock(day: Date, clock: string): Date | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(clock);
  if (match === null) {
    return null;
  }
  return atMinutes(day, Number(match[1]) * 60 + Number(match[2]));
}

/**
 * The week's meal times from the menus page's schedule table, whose rows are: hall ID, date,
 * weekday, meal, start and end in 24-hour time, then the same in 12-hour time.
 */
export function parseHours(html: string): MealPeriod[] {
  const table = /<table id="sTable">([\s\S]*?)<\/table>/.exec(html);
  if (table === null) {
    return [];
  }
  const periods: MealPeriod[] = [];
  for (const [, row] of table[1].matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
    const cells = [...row.matchAll(/<td>([\s\S]*?)<\/td>/g)].map(([, cell]) => cell.trim());
    const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cells[1] ?? '');
    if (cells.length < 6 || dateMatch === null) {
      continue;
    }
    const day = new Date(Number(dateMatch[1]), Number(dateMatch[2]) - 1, Number(dateMatch[3]));
    const startsAt = atClock(day, cells[4]);
    const endsAt = atClock(day, cells[5]);
    if (startsAt !== null && endsAt !== null && cells[3] !== '') {
      periods.push({ hallId: Number(cells[0]), name: decodeEntities(cells[3]), startsAt, endsAt });
    }
  }
  return periods.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

function decodeEntities(text: string): string {
  return text
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

export async function fetchHours(): Promise<MealPeriod[]> {
  let response: Response;
  try {
    response = await fetch(HOURS_URL);
  } catch {
    throw new Error("Couldn't reach University Housing.");
  }
  if (!response.ok) {
    throw new Error(`University Housing returned status ${response.status}.`);
  }
  const periods = parseHours(await response.text());
  if (periods.length === 0) {
    throw new Error('University Housing didn’t list any dining hours.');
  }
  return periods;
}

/** Hours change rarely; the Day tab and the menus page share one copy per half hour. */
const HOURS_CACHE_MS = 30 * 60_000;
let hoursCache: { at: number; hours: Promise<MealPeriod[]> } | null = null;

export function cachedHours(now = Date.now()): Promise<MealPeriod[]> {
  if (hoursCache !== null && now - hoursCache.at < HOURS_CACHE_MS) {
    return hoursCache.hours;
  }
  const hours = fetchHours();
  const entry = { at: now, hours };
  hoursCache = entry;
  hours.catch(() => {
    if (hoursCache === entry) {
      hoursCache = null;
    }
  });
  return hours;
}

/** Every meal's menu at one hall on one day. */
export async function fetchMenu(hallId: number, day: Date): Promise<MenuRow[]> {
  let response: Response;
  try {
    response = await fetch(MENU_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ DiningOptionID: String(hallId), mealDate: dayKey(day) }),
    });
  } catch {
    throw new Error("Couldn't reach University Housing.");
  }
  if (!response.ok) {
    throw new Error(`University Housing returned status ${response.status}.`);
  }
  const rows: unknown = await response.json();
  return Array.isArray(rows) ? rows.filter(isMenuRow) : [];
}

function isMenuRow(value: unknown): value is MenuRow {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const row = value as Record<string, unknown>;
  return (
    typeof row.Meal === 'string' &&
    typeof row.FormalName === 'string' &&
    typeof row.Course === 'string' &&
    typeof row.CourseSort === 'number'
  );
}

/**
 * One meal's menu, grouped by station (in the order the menu lists them) and then by course
 * (in University Housing's course order), each dish once.
 */
export function menuForMeal(rows: MenuRow[], meal: string, hallName: string): MenuStation[] {
  type Courses = Map<string, { sort: number; items: MenuItem[] }>;
  const stations = new Map<string, Courses>();
  for (const row of rows) {
    if (row.Meal !== meal || row.FormalName.trim() === '') {
      continue;
    }
    const stationName = row.ServingUnit?.trim() || hallName;
    const courses: Courses = stations.get(stationName) ?? new Map();
    stations.set(stationName, courses);
    const course = courses.get(row.Course) ?? { sort: row.CourseSort, items: [] };
    courses.set(row.Course, course);
    const name = row.FormalName.trim();
    if (course.items.some((item) => item.name === name)) {
      continue;
    }
    const traits = (row.Traits ?? '')
      .split(',')
      .map((trait) => trait.trim())
      .filter((trait) => trait !== '');
    course.items.push({
      name,
      diets: traits.filter((trait) => DIETS.has(trait)),
      contains: traits.filter((trait) => !DIETS.has(trait)),
    });
  }
  return [...stations].map(([name, courses]) => ({
    name,
    courses: [...courses]
      .sort(([, a], [, b]) => a.sort - b.sort)
      .map(([courseName, { items }]) => ({ name: courseName, items })),
  }));
}

/** A hall's meals on one day, earliest first. */
export function mealsOn(periods: MealPeriod[], hallId: number, day: Date): MealPeriod[] {
  const key = dayKey(day);
  return periods.filter((period) => period.hallId === hallId && dayKey(period.startsAt) === key);
}

/** The meal being served now at a hall, else the next one, or null with nothing listed. */
export function mealToShow(periods: MealPeriod[], hallId: number, now: Date): MealPeriod | null {
  const ahead = periods.filter((period) => period.hallId === hallId && period.endsAt > now);
  return ahead.find((period) => period.startsAt <= now) ?? ahead[0] ?? null;
}

/** "Lunch until 2:00 PM", "Dinner at 4:30 PM", "Breakfast tomorrow at 7:00 AM". */
export function describeMeal(period: MealPeriod | null, now: Date): string {
  if (period === null) {
    return 'No hours posted this week';
  }
  if (period.startsAt <= now) {
    return `${period.name} until ${formatClockTime(period.endsAt)}`;
  }
  const day = relativeDayName(period.startsAt, now);
  const when = day === 'Today' ? '' : day === 'Tomorrow' ? 'tomorrow ' : `${day} `;
  return `${period.name} ${when}at ${formatClockTime(period.startsAt)}`;
}

/** Every hall with how far it is from `origin`, nearest first; in the usual order without one. */
export function hallsByDistance(
  origin: LatLng | null,
): { hall: DiningHall; meters: number | null }[] {
  if (origin === null) {
    return DINING_HALLS.map((hall) => ({ hall, meters: null }));
  }
  return DINING_HALLS.map((hall) => ({ hall, meters: distanceMeters(origin, hall.location) })).sort(
    (a, b) => a.meters - b.meters,
  );
}

const METERS_PER_MILE = 1609.34;

/** "0.3 mi", or "500 ft" when it's very close. */
export function formatDistance(meters: number): string {
  const miles = meters / METERS_PER_MILE;
  if (miles < 0.1) {
    return `${Math.max(50, Math.round((meters * 3.281) / 50) * 50)} ft`;
  }
  return `${miles.toFixed(1)} mi`;
}

/** "chicken tenders" for "Chicken  Tenders ", so a starred dish matches wherever it's served. */
export function dishKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** One hall's menu for one day, as downloaded. */
export type DayMenu = { hallId: number; day: Date; rows: MenuRow[] };

/** A favorite dish on an upcoming meal: "Chicken tenders, Ikenberry, Thursday dinner". */
export type FavoriteServing = { dish: string; hall: DiningHall; meal: MealPeriod };

/** Every upcoming meal serving a starred dish, soonest first, each dish once per meal. */
export function findFavorites(
  menus: DayMenu[],
  periods: MealPeriod[],
  favorites: string[],
  now: Date,
): FavoriteServing[] {
  const wanted = new Set(favorites.map(dishKey));
  const servings: FavoriteServing[] = [];
  const seen = new Set<string>();
  for (const menu of menus) {
    const hall = DINING_HALLS.find((candidate) => candidate.id === menu.hallId);
    if (hall === undefined) {
      continue;
    }
    for (const row of menu.rows) {
      const key = dishKey(row.FormalName);
      if (!wanted.has(key)) {
        continue;
      }
      const meal = mealsOn(periods, hall.id, menu.day).find((period) => period.name === row.Meal);
      const id = `${key}|${hall.id}|${meal?.startsAt.getTime()}`;
      if (meal === undefined || meal.endsAt <= now || seen.has(id)) {
        continue;
      }
      seen.add(id);
      servings.push({ dish: row.FormalName.trim(), hall, meal });
    }
  }
  return servings.sort((a, b) => a.meal.startsAt.getTime() - b.meal.startsAt.getTime());
}

/** "Ikenberry · today, lunch", "PAR · tomorrow, dinner", "ISR · Thursday, breakfast". */
export function describeServing(serving: FavoriteServing, now: Date): string {
  const day = relativeDayName(serving.meal.startsAt, now);
  const when = day === 'Today' ? 'today' : day === 'Tomorrow' ? 'tomorrow' : day;
  return `${serving.hall.name} · ${when}, ${serving.meal.name.toLowerCase()}`;
}

/** "Chicken tenders at Ikenberry for dinner", for the favorites served on one day. */
export function favoritesOnDay(servings: FavoriteServing[], day: Date): string[] {
  const key = dayKey(day);
  return servings
    .filter((serving) => dayKey(serving.meal.startsAt) === key)
    .map(
      (serving) => `${serving.dish} at ${serving.hall.name} for ${serving.meal.name.toLowerCase()}`,
    );
}

/** On days without a morning briefing, favorites get their own alert at this time. */
const FAVORITES_ALERT_MINUTES = 9 * 60;

/** "Chicken tenders at Ikenberry for dinner today", at 9 AM, or null with no favorites that day. */
export function favoritesAlert(lines: string[], day: Date): LeaveReminder | null {
  if (lines.length === 0) {
    return null;
  }
  return {
    // Shares the "leave-" prefix so it's scheduled and cleared with the other reminders.
    id: `leave-favorites-${dayKey(day)}`,
    at: atMinutes(startOfDay(day), FAVORITES_ALERT_MINUTES),
    title: lines.length === 1 ? `${lines[0]} today` : `${lines.length} of your favorites today`,
    body:
      lines.length === 1 ? 'One of your starred dishes is on the menu.' : `${lines.join('. ')}.`,
  };
}
