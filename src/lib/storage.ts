import AsyncStorage from '@react-native-async-storage/async-storage';

import { FALL_2026, isSemester, type Semester } from '@/lib/semester';

import { buildingFromLocation } from '@/lib/class-import';
import { type DiningDollars, isDiningDollars } from '@/lib/dining-dollars';
import { type ExamChecklists, isExamChecklists } from '@/lib/exam-day';
import { type FeedbackEntry, isFeedbackEntry } from '@/lib/feedback';
import { type CourseGrade, DEFAULT_CUTOFFS, isCourseGrade } from '@/lib/grades';
import { DEFAULT_HALL_INFO, type HallInfo, isHallInfo } from '@/lib/hall-info';
import { DEFAULT_LAUNDRY, isLaundryState, type LaundryState } from '@/lib/laundry';
import { isSavedPlace, type SavedPlace } from '@/lib/places';
import { isMorningLog, type MorningLog } from '@/lib/prep-time';
import { type ActiveTimer, isActiveTimer } from '@/lib/study-timer';

import {
  type ClassMeeting,
  DEFAULT_SETTINGS,
  isValidMinutesOfDay,
  type PlannerSettings,
} from '@/lib/schedule';
import { isTodoItem, type TodoItem } from '@/lib/todos';

// Sample mode keeps its own copy of everything under this prefix, so trying the app with a
// sample student's week never touches your real classes, to-dos, or settings.
const SAMPLE_PREFIX = 'sample/';
let keyPrefix = '';

/** Switches every load and save to the sample copy (true) or your real data (false). */
export function setSampleStorage(on: boolean): void {
  keyPrefix = on ? SAMPLE_PREFIX : '';
}

/** Whether loads and saves go to the sample copy right now. */
export function isSampleStorage(): boolean {
  return keyPrefix === SAMPLE_PREFIX;
}

function storageKey(key: string): string {
  return `${keyPrefix}${key}`;
}

const CLASSES_KEY = 'planner/classes/v1';
const SETTINGS_KEY = 'planner/settings/v1';
const PLACES_KEY = 'planner/places/v1';
const SEMESTER_KEY = 'planner/semester/v1';
// Sample mode's week has classes every week; your real data uses Fall 2026's dates.
export const SAMPLE_SEMESTER: Semester = {
  name: 'Sample week',
  firstDay: '2000-01-01',
  lastClassDay: '2099-12-31',
  readingDay: '2099-12-31',
  finalsStart: '2099-12-31',
  finalsEnd: '2099-12-31',
  daysOff: [],
  cancelled: [],
};

export type PlannerData = {
  classes: ClassMeeting[];
  settings: PlannerSettings;
  places: SavedPlace[];
  semester: Semester;
};

export function isClassMeeting(value: unknown): value is ClassMeeting {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const meeting = value as Record<string, unknown>;
  return (
    typeof meeting.id === 'string' &&
    typeof meeting.name === 'string' &&
    typeof meeting.building === 'string' &&
    Array.isArray(meeting.days) &&
    meeting.days.every((day) => Number.isInteger(day) && day >= 0 && day <= 6) &&
    typeof meeting.startMinutes === 'number' &&
    isValidMinutesOfDay(meeting.startMinutes) &&
    typeof meeting.endMinutes === 'number' &&
    isValidMinutesOfDay(meeting.endMinutes)
  );
}

function parseClasses(json: string | null): ClassMeeting[] {
  if (json === null) {
    return [];
  }
  const parsed: unknown = JSON.parse(json);
  if (!Array.isArray(parsed)) {
    return [];
  }
  // Classes imported before 2026-10-09 may still hold the U of I "Campus: … Building: … Room:"
  // text as their building; clean it on the way in so trips go to the right place.
  // (Duplicates are shown on the Classes tab so they can be removed, not hidden here.)
  return parsed
    .filter(isClassMeeting)
    .map((meeting) => ({ ...meeting, building: buildingFromLocation(meeting.building) }));
}

function parseHomePlace(value: unknown): PlannerSettings['homePlace'] {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const place = value as Record<string, unknown>;
  return typeof place.latitude === 'number' &&
    typeof place.longitude === 'number' &&
    typeof place.formattedAddress === 'string'
    ? {
        latitude: place.latitude,
        longitude: place.longitude,
        formattedAddress: place.formattedAddress,
      }
    : null;
}

function parseSettings(json: string | null): PlannerSettings {
  if (json === null) {
    return DEFAULT_SETTINGS;
  }
  const parsed = JSON.parse(json) as Partial<PlannerSettings>;
  return {
    homeAddress:
      typeof parsed.homeAddress === 'string' ? parsed.homeAddress : DEFAULT_SETTINGS.homeAddress,
    homePlace: parseHomePlace(parsed.homePlace),
    prepMinutes:
      typeof parsed.prepMinutes === 'number' ? parsed.prepMinutes : DEFAULT_SETTINGS.prepMinutes,
    bufferMinutes:
      typeof parsed.bufferMinutes === 'number'
        ? parsed.bufferMinutes
        : DEFAULT_SETTINGS.bufferMinutes,
    travelMode:
      parsed.travelMode === 'walk' || parsed.travelMode === 'bus'
        ? parsed.travelMode
        : DEFAULT_SETTINGS.travelMode,
    canvasFeedUrl:
      typeof parsed.canvasFeedUrl === 'string'
        ? parsed.canvasFeedUrl
        : DEFAULT_SETTINGS.canvasFeedUrl,
    leaveReminders:
      typeof parsed.leaveReminders === 'boolean'
        ? parsed.leaveReminders
        : DEFAULT_SETTINGS.leaveReminders,
    eveningHeadsUp:
      typeof parsed.eveningHeadsUp === 'boolean'
        ? parsed.eveningHeadsUp
        : DEFAULT_SETTINGS.eveningHeadsUp,
    morningBriefing:
      typeof parsed.morningBriefing === 'boolean'
        ? parsed.morningBriefing
        : DEFAULT_SETTINGS.morningBriefing,
    bedtimeReminder:
      typeof parsed.bedtimeReminder === 'boolean'
        ? parsed.bedtimeReminder
        : DEFAULT_SETTINGS.bedtimeReminder,
    sleepMinutes:
      typeof parsed.sleepMinutes === 'number' &&
      parsed.sleepMinutes >= 4 * 60 &&
      parsed.sleepMinutes <= 12 * 60
        ? parsed.sleepMinutes
        : DEFAULT_SETTINGS.sleepMinutes,
    setupHidden: parsed.setupHidden === true,
    canvasSkipped: parsed.canvasSkipped === true,
    eveningMinutes:
      typeof parsed.eveningMinutes === 'number' && isValidMinutesOfDay(parsed.eveningMinutes)
        ? parsed.eveningMinutes
        : DEFAULT_SETTINGS.eveningMinutes,
  };
}

export async function loadPlannerData(): Promise<PlannerData> {
  const [classesJson, settingsJson, placesJson, semesterJson] = await Promise.all([
    AsyncStorage.getItem(storageKey(CLASSES_KEY)),
    AsyncStorage.getItem(storageKey(SETTINGS_KEY)),
    AsyncStorage.getItem(storageKey(PLACES_KEY)),
    AsyncStorage.getItem(storageKey(SEMESTER_KEY)),
  ]);
  const semester: unknown = semesterJson === null ? null : JSON.parse(semesterJson);
  const places: unknown = placesJson === null ? [] : JSON.parse(placesJson);
  return {
    classes: parseClasses(classesJson),
    settings: parseSettings(settingsJson),
    places: Array.isArray(places) ? places.filter(isSavedPlace) : [],
    semester: isSemester(semester)
      ? semester
      : keyPrefix === SAMPLE_PREFIX
        ? SAMPLE_SEMESTER
        : FALL_2026,
  };
}

export async function saveSemester(semester: Semester): Promise<void> {
  await AsyncStorage.setItem(storageKey(SEMESTER_KEY), JSON.stringify(semester));
}

export async function savePlaces(places: SavedPlace[]): Promise<void> {
  await AsyncStorage.setItem(storageKey(PLACES_KEY), JSON.stringify(places));
}

export async function saveClasses(classes: ClassMeeting[]): Promise<void> {
  await AsyncStorage.setItem(storageKey(CLASSES_KEY), JSON.stringify(classes));
}

export async function saveSettings(settings: PlannerSettings): Promise<void> {
  await AsyncStorage.setItem(storageKey(SETTINGS_KEY), JSON.stringify(settings));
}

const TODOS_KEY = 'planner/todos/v1';

export async function loadTodos(): Promise<TodoItem[]> {
  const json = await AsyncStorage.getItem(storageKey(TODOS_KEY));
  if (json === null) {
    return [];
  }
  const parsed: unknown = JSON.parse(json);
  return Array.isArray(parsed) ? parsed.filter(isTodoItem) : [];
}

export async function saveTodos(todos: TodoItem[]): Promise<void> {
  await AsyncStorage.setItem(storageKey(TODOS_KEY), JSON.stringify(todos));
}

const GRADES_KEY = 'planner/grades/v1';

/** Sample mode's courses, so a classmate sees the Grades sheet working right away. */
export const SAMPLE_COURSE_GRADES: CourseGrade[] = [
  {
    course: 'MATH 241',
    currentPercent: 88.4,
    finalWeightPercent: 30,
    goal: 'A-',
    cutoffs: DEFAULT_CUTOFFS,
  },
  {
    course: 'CS 124',
    currentPercent: 95.2,
    finalWeightPercent: 20,
    goal: 'A',
    cutoffs: DEFAULT_CUTOFFS,
  },
];

/** Your courses on the Grades sheet; in sample mode with none saved, the sample courses. */
export async function loadCourseGrades(): Promise<CourseGrade[]> {
  const json = await AsyncStorage.getItem(storageKey(GRADES_KEY));
  if (json === null) {
    return keyPrefix === SAMPLE_PREFIX ? SAMPLE_COURSE_GRADES : [];
  }
  const parsed: unknown = JSON.parse(json);
  return Array.isArray(parsed) ? parsed.filter(isCourseGrade) : [];
}

export async function saveCourseGrades(grades: CourseGrade[]): Promise<void> {
  await AsyncStorage.setItem(storageKey(GRADES_KEY), JSON.stringify(grades));
}

// About your real data, so it isn't kept per sample copy.
const LAST_BACKUP_KEY = 'app/last-backup/v1';

/** When your data was last backed up from this phone, or null if never. */
export async function loadLastBackupAt(): Promise<Date | null> {
  const value = await AsyncStorage.getItem(LAST_BACKUP_KEY);
  const date = value === null ? null : new Date(value);
  return date !== null && Number.isFinite(date.getTime()) ? date : null;
}

export async function saveLastBackupAt(at: Date): Promise<void> {
  await AsyncStorage.setItem(LAST_BACKUP_KEY, at.toISOString());
}

const EXAM_CHECKLIST_KEY = 'planner/exam-checklist/v1';

/** What's ticked on each exam's what-to-bring list, by the exam's id. */
export async function loadExamChecklists(): Promise<ExamChecklists> {
  const json = await AsyncStorage.getItem(storageKey(EXAM_CHECKLIST_KEY));
  if (json === null) {
    return {};
  }
  const parsed: unknown = JSON.parse(json);
  return isExamChecklists(parsed) ? parsed : {};
}

export async function saveExamChecklists(checklists: ExamChecklists): Promise<void> {
  await AsyncStorage.setItem(storageKey(EXAM_CHECKLIST_KEY), JSON.stringify(checklists));
}

const TIMER_KEY = 'planner/timer/v1';

/** The running study timer, or null if none is running. */
export async function loadTimer(): Promise<ActiveTimer | null> {
  const json = await AsyncStorage.getItem(storageKey(TIMER_KEY));
  if (json === null) {
    return null;
  }
  const parsed: unknown = JSON.parse(json);
  return isActiveTimer(parsed) ? parsed : null;
}

export async function saveTimer(timer: ActiveTimer | null): Promise<void> {
  if (timer === null) {
    await AsyncStorage.removeItem(storageKey(TIMER_KEY));
  } else {
    await AsyncStorage.setItem(storageKey(TIMER_KEY), JSON.stringify(timer));
  }
}

const MORNINGS_KEY = 'planner/mornings/v1';

export async function loadMornings(): Promise<MorningLog[]> {
  const json = await AsyncStorage.getItem(storageKey(MORNINGS_KEY));
  if (json === null) {
    return [];
  }
  const parsed: unknown = JSON.parse(json);
  return Array.isArray(parsed) ? parsed.filter(isMorningLog) : [];
}

export async function saveMornings(mornings: MorningLog[]): Promise<void> {
  await AsyncStorage.setItem(storageKey(MORNINGS_KEY), JSON.stringify(mornings));
}

// These two are app-wide, not part of either copy.
const SAMPLE_MODE_KEY = 'app/sample-mode/v1';
const WELCOME_SEEN_KEY = 'app/welcome-seen/v1';

export async function loadSampleMode(): Promise<boolean> {
  return (await AsyncStorage.getItem(SAMPLE_MODE_KEY)) === 'on';
}

export async function saveSampleMode(on: boolean): Promise<void> {
  await AsyncStorage.setItem(SAMPLE_MODE_KEY, on ? 'on' : 'off');
}

export async function loadWelcomeSeen(): Promise<boolean> {
  return (await AsyncStorage.getItem(WELCOME_SEEN_KEY)) === 'yes';
}

export async function saveWelcomeSeen(): Promise<void> {
  await AsyncStorage.setItem(WELCOME_SEEN_KEY, 'yes');
}

// Feedback is app-wide too: what classmates write while trying sample data is kept.
const FEEDBACK_KEY = 'app/feedback/v1';

export async function loadFeedback(): Promise<FeedbackEntry[]> {
  const json = await AsyncStorage.getItem(FEEDBACK_KEY);
  if (json === null) {
    return [];
  }
  const parsed: unknown = JSON.parse(json);
  return Array.isArray(parsed) ? parsed.filter(isFeedbackEntry) : [];
}

export async function saveFeedback(entries: FeedbackEntry[]): Promise<void> {
  await AsyncStorage.setItem(FEEDBACK_KEY, JSON.stringify(entries));
}

const FAVORITE_DISHES_KEY = 'dorm/favorite-dishes/v1';

/** Dishes starred on the dining menus, by name. */
export async function loadFavoriteDishes(): Promise<string[]> {
  const json = await AsyncStorage.getItem(storageKey(FAVORITE_DISHES_KEY));
  if (json === null) {
    return [];
  }
  const parsed: unknown = JSON.parse(json);
  return Array.isArray(parsed)
    ? parsed.filter((name): name is string => typeof name === 'string')
    : [];
}

export async function saveFavoriteDishes(names: string[]): Promise<void> {
  await AsyncStorage.setItem(storageKey(FAVORITE_DISHES_KEY), JSON.stringify(names));
}

const DINING_DOLLARS_KEY = 'dorm/dining-dollars/v1';

/** Your Dining Dollars balance and purchases, or null before you've set it up. */
export async function loadDiningDollars(): Promise<DiningDollars | null> {
  const json = await AsyncStorage.getItem(storageKey(DINING_DOLLARS_KEY));
  if (json === null) {
    return null;
  }
  const parsed: unknown = JSON.parse(json);
  return isDiningDollars(parsed) ? parsed : null;
}

export async function saveDiningDollars(dollars: DiningDollars | null): Promise<void> {
  if (dollars === null) {
    await AsyncStorage.removeItem(storageKey(DINING_DOLLARS_KEY));
  } else {
    await AsyncStorage.setItem(storageKey(DINING_DOLLARS_KEY), JSON.stringify(dollars));
  }
}

const LAUNDRY_KEY = 'dorm/laundry/v1';

/** Laundry timers and usual cycle lengths. */
export async function loadLaundry(): Promise<LaundryState> {
  const json = await AsyncStorage.getItem(storageKey(LAUNDRY_KEY));
  if (json === null) {
    return DEFAULT_LAUNDRY;
  }
  const parsed: unknown = JSON.parse(json);
  return isLaundryState(parsed) ? parsed : DEFAULT_LAUNDRY;
}

export async function saveLaundry(state: LaundryState): Promise<void> {
  await AsyncStorage.setItem(storageKey(LAUNDRY_KEY), JSON.stringify(state));
}

const HALL_INFO_KEY = 'dorm/hall-info/v1';

/** Your hall's desk, package pickup, and quiet hours, or what we found before you edit them. */
export async function loadHallInfo(): Promise<HallInfo> {
  const json = await AsyncStorage.getItem(storageKey(HALL_INFO_KEY));
  if (json === null) {
    return DEFAULT_HALL_INFO;
  }
  const parsed: unknown = JSON.parse(json);
  return isHallInfo(parsed) ? parsed : DEFAULT_HALL_INFO;
}

export async function saveHallInfo(info: HallInfo): Promise<void> {
  await AsyncStorage.setItem(storageKey(HALL_INFO_KEY), JSON.stringify(info));
}
