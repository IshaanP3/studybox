/**
 * Backup and restore: a round trip gives back exactly what was there; the Canvas token, the
 * sample copy, and a running timer never go in; other apps' and newer files are refused; and a
 * broken part is skipped and named while the rest is restored.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { describeBackup, makeBackup, partName, readBackup, restoreBackup } from '@/lib/backup';
import { DEFAULT_CUTOFFS } from '@/lib/grades';
import { DEFAULT_LAUNDRY } from '@/lib/laundry';
import { SAMPLE_HALL_INFO, sampleDiningDollars, sampleWeek } from '@/lib/sample-data';
import { FALL_2026 } from '@/lib/semester';
import {
  loadCourseGrades,
  loadDiningDollars,
  loadExamChecklists,
  loadFavoriteDishes,
  loadFeedback,
  loadHallInfo,
  loadLaundry,
  loadMornings,
  loadPlannerData,
  loadTodos,
  saveClasses,
  saveCourseGrades,
  saveDiningDollars,
  saveExamChecklists,
  saveFavoriteDishes,
  saveFeedback,
  saveHallInfo,
  saveLaundry,
  saveMornings,
  savePlaces,
  saveSemester,
  saveSettings,
  saveTimer,
  saveTodos,
  setSampleStorage,
} from '@/lib/storage';

const NOW = new Date(2026, 10, 24, 20, 0);

async function fillEverything() {
  const week = sampleWeek(NOW);
  await saveClasses(week.classes);
  await saveSettings(week.settings);
  await savePlaces(week.places);
  await saveTodos(week.todos);
  await saveMornings([
    { date: '2026-11-23', wakeAt: '2026-11-23T08:10:00.000Z', leaveAt: '2026-11-23T08:52:00.000Z' },
  ]);
  await saveFeedback([
    {
      id: 'f1',
      at: NOW.toISOString(),
      name: 'Sam',
      screen: 'Day',
      liked: 'The bus countdown',
      confusing: '',
      rating: 5,
    },
  ]);
  await saveFavoriteDishes(['Chicken tenders']);
  await saveDiningDollars(sampleDiningDollars(NOW));
  await saveLaundry(DEFAULT_LAUNDRY);
  await saveHallInfo(SAMPLE_HALL_INFO);
}

async function everything() {
  return {
    planner: await loadPlannerData(),
    todos: await loadTodos(),
    mornings: await loadMornings(),
    feedback: await loadFeedback(),
    favorites: await loadFavoriteDishes(),
    dollars: await loadDiningDollars(),
    laundry: await loadLaundry(),
    hall: await loadHallInfo(),
  };
}

beforeEach(async () => {
  setSampleStorage(false);
  await AsyncStorage.clear();
});

it('gives back exactly what was there after a backup, a wipe, and a restore', async () => {
  await fillEverything();
  const before = await everything();
  const text = JSON.stringify(await makeBackup(NOW));
  await AsyncStorage.clear();
  const read = readBackup(text);
  if (!read.ok) throw new Error(read.problem);
  expect(read.skipped).toEqual([]);
  await restoreBackup(read);
  expect(await everything()).toEqual(before);
});

it('says what a backup holds', async () => {
  await fillEverything();
  expect(describeBackup(await makeBackup(NOW))).toMatch(
    /^\d+ classes, 2 saved places|^\d+ classes, \d+ places, \d+ to-dos, 1 morning, 1 feedback entry, 1 favorite food, Dining Dollars, laundry, hall info$/,
  );
});

it('never includes the Canvas token, the sample copy, or a running timer', async () => {
  await fillEverything();
  await saveTimer({
    todoId: 'mp4',
    title: 'MP4',
    startedAt: NOW.toISOString(),
    plannedMinutes: 120,
  } as never);
  await AsyncStorage.setItem('canvasAccessToken', 'secret-token-123');
  setSampleStorage(true);
  await saveClasses([
    {
      id: 'sample-only',
      name: 'SAMPLE 999',
      building: 'Nowhere',
      days: [1],
      startMinutes: 600,
      endMinutes: 650,
    },
  ]);
  setSampleStorage(false);
  const text = JSON.stringify(await makeBackup(NOW));
  expect(text).not.toContain('secret-token-123');
  expect(text).not.toContain('canvasAccessToken');
  expect(text).not.toContain('SAMPLE 999');
  expect(text).not.toContain('planner/timer');
});

it("refuses another app's file and a newer StudyBox's", () => {
  expect(readBackup('{"app":"OtherApp","version":1,"data":{}}')).toEqual({
    ok: false,
    problem: "This file isn't a StudyBox backup.",
  });
  expect(readBackup('not json')).toMatchObject({ ok: false });
  expect(readBackup('{"app":"StudyBox","version":2,"data":{}}')).toEqual({
    ok: false,
    problem: 'This backup was made by a newer StudyBox. Update the app first.',
  });
});

it('skips a broken part, names it, and restores the rest', async () => {
  await fillEverything();
  const file = await makeBackup(NOW);
  file.data['planner/todos/v1'] = [{ title: 'missing everything else' }];
  await AsyncStorage.clear();
  const read = readBackup(JSON.stringify(file));
  if (!read.ok) throw new Error(read.problem);
  expect(read.skipped.map(partName)).toEqual(['to-dos']);
  await restoreBackup(read);
  expect(await loadTodos()).toEqual([]);
  expect((await loadPlannerData()).classes.length).toBeGreaterThan(0);
});

describe('the semester, grades, and exam checklists', () => {
  const myGrades = [
    {
      course: 'MATH 241',
      currentPercent: 88.4,
      finalWeightPercent: 30,
      goal: 'A-',
      cutoffs: DEFAULT_CUTOFFS,
    },
  ];
  const mySemester = { ...FALL_2026, cancelled: [{ classId: 'cs124', date: '2026-12-02' }] };
  const ticks = { 'final-math': ['iCard', 'Pencils'] };

  async function fillFinalsData() {
    await Promise.all([
      saveSemester(mySemester),
      saveCourseGrades(myGrades),
      saveExamChecklists(ticks),
    ]);
  }

  it('come back exactly after a backup, a wipe, and a restore', async () => {
    await fillEverything();
    await fillFinalsData();
    const text = JSON.stringify(await makeBackup(NOW));
    await AsyncStorage.clear();
    const read = readBackup(text);
    if (!read.ok) throw new Error(read.problem);
    expect(read.skipped).toEqual([]);
    await restoreBackup(read);
    expect((await loadPlannerData()).semester).toEqual(mySemester);
    expect(await loadCourseGrades()).toEqual(myGrades);
    expect(await loadExamChecklists()).toEqual(ticks);
  });

  it('skips damaged grades, names them, and restores the rest', async () => {
    await fillEverything();
    await fillFinalsData();
    const file = await makeBackup(NOW);
    file.data['planner/grades/v1'] = [{ course: 'MATH 241', currentPercent: 'ninety' }];
    await AsyncStorage.clear();
    const read = readBackup(JSON.stringify(file));
    if (!read.ok) throw new Error(read.problem);
    expect(read.skipped.map(partName)).toEqual(['grades']);
    await restoreBackup(read);
    expect(await loadCourseGrades()).toEqual([]);
    expect(await loadExamChecklists()).toEqual(ticks);
  });

  it('refuses to restore in sample mode, so your real data is never mixed with the sample', async () => {
    await fillEverything();
    const read = readBackup(JSON.stringify(await makeBackup(NOW)));
    if (!read.ok) throw new Error(read.problem);
    setSampleStorage(true);
    await expect(restoreBackup(read)).rejects.toThrow('Exit sample data first');
  });
});

it('leaves empty lists out of what a backup holds', () => {
  const file = {
    app: 'StudyBox' as const,
    version: 1,
    exportedAt: NOW.toISOString(),
    data: { 'planner/mornings/v1': [], 'planner/todos/v1': [] },
  };
  expect(describeBackup(file)).toBe('');
});
