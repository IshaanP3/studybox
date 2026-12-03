/**
 * The Grades sheet: starting empty, adding a course from To-Do's course codes, typing 88.4 and
 * 30, and picking A- shows "You need 93.8% on the final for an A-." and saves it. Saved courses
 * load with a damaged entry skipped, and sample mode has courses to show.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, screen } from '@testing-library/react-native';

import { GradesSheet } from '@/components/grades-sheet';
import { DEFAULT_CUTOFFS } from '@/lib/grades';
import { loadCourseGrades, SAMPLE_COURSE_GRADES, setSampleStorage } from '@/lib/storage';
import { renderWithStores } from '@/test-utils/render-with-stores';

beforeEach(async () => {
  setSampleStorage(false);
  await AsyncStorage.clear();
});

it('works out what MATH 241 needs on the final, and saves it', async () => {
  await renderWithStores(
    <GradesSheet visible onClose={() => undefined} courseCodes={['CS 124', 'MATH 241']} />,
  );
  expect(await screen.findByText('Add a course to see what you need on its final.')).toBeTruthy();

  await fireEvent.press(screen.getByText('MATH 241'));
  await fireEvent.changeText(
    await screen.findByLabelText('MATH 241: your grade now, in percent'),
    '88.4',
  );
  await fireEvent.changeText(
    screen.getByLabelText('MATH 241: how much the final counts, in percent'),
    '30',
  );
  await fireEvent.press(screen.getByLabelText('Aim for A- in MATH 241'));

  expect(await screen.findByText('You need 93.8% on the final for an A-.')).toBeTruthy();
  expect(screen.getByText('Needs 93.8% on the final')).toBeTruthy();
  expect((await screen.findAllByText('Out of reach')).length).toBeGreaterThan(0); // the A
  const [saved] = await loadCourseGrades();
  expect(saved).toMatchObject({
    course: 'MATH 241',
    currentPercent: 88.4,
    finalWeightPercent: 30,
    goal: 'A-',
  });
});

it('shows the error under the field for a number it can’t use', async () => {
  await renderWithStores(
    <GradesSheet visible onClose={() => undefined} courseCodes={['CS 124']} />,
  );
  await fireEvent.press(await screen.findByText('CS 124'));
  await fireEvent.changeText(
    await screen.findByLabelText('CS 124: how much the final counts, in percent'),
    '0',
  );
  expect(
    await screen.findByText('How much the final counts should be from 1 to 100, like 30.'),
  ).toBeTruthy();
});

it('loads saved courses, skipping a damaged one', async () => {
  const good = {
    course: 'PHYS 211',
    currentPercent: 81,
    finalWeightPercent: 25,
    goal: 'B+',
    cutoffs: DEFAULT_CUTOFFS,
  };
  await AsyncStorage.setItem(
    'planner/grades/v1',
    JSON.stringify([good, { course: 'Broken', currentPercent: 'ninety' }]),
  );
  expect(await loadCourseGrades()).toEqual([good]);
});

it('has sample courses in sample mode, and none of your own to start', async () => {
  expect(await loadCourseGrades()).toEqual([]);
  setSampleStorage(true);
  expect(await loadCourseGrades()).toEqual(SAMPLE_COURSE_GRADES);
});
