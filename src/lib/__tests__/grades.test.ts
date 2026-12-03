/**
 * "What do I need on the final?": the math matches working it out by hand, the answer is never
 * just short, and "locked in" and "out of reach" are said plainly.
 */
import {
  type CourseGrade,
  DEFAULT_CUTOFFS,
  describeNeed,
  finishingPercent,
  gradeProblem,
  neededOnFinal,
  needsByLetter,
} from '@/lib/grades';

const math241: CourseGrade = {
  course: 'MATH 241',
  currentPercent: 88.4,
  finalWeightPercent: 30,
  goal: 'A-',
  cutoffs: DEFAULT_CUTOFFS,
};
const needFor = (grade: CourseGrade, letter: string) =>
  needsByLetter(grade).find((need) => need.letter === letter)!;

it('matches the hand math: 88.4% now, a 30% final, an A- at 90 needs 93.73%', () => {
  // (90 − 88.4 × 0.7) ÷ 0.3 = 93.733…
  expect(neededOnFinal(88.4, 30, 90)).toBeCloseTo(93.7333, 4);
  const aMinus = needFor(math241, 'A-');
  expect(aMinus.needed).toBe(93.8); // rounded up, so it's never just short
  expect(finishingPercent(math241, aMinus.needed)).toBeGreaterThanOrEqual(90);
  expect(describeNeed(math241, aMinus)).toBe('You need 93.8% on the final for an A-.');
});

it('lists A down to C, best first, with locked-in and out-of-reach letters', () => {
  const needs = needsByLetter({ ...math241, currentPercent: 95, finalWeightPercent: 20 });
  expect(needs.map((need) => need.letter)).toEqual(['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C']);
  // 95 × 0.8 = 76 already, so a C (73) needs nothing at all
  expect(needs.find((need) => need.letter === 'C')!.status).toBe('locked-in');
  const out = needFor({ ...math241, currentPercent: 70 }, 'A');
  expect(out.status).toBe('out-of-reach');
  expect(describeNeed({ ...math241, currentPercent: 70 }, out)).toBe(
    'An A is out of reach: even 100% on the final gives 79%.',
  );
});

it('says when a letter is locked in, using "a" or "an" correctly', () => {
  const safe = { ...math241, currentPercent: 99, finalWeightPercent: 10 };
  expect(describeNeed(safe, needFor(safe, 'B+'))).toBe(
    'A B+ is locked in: even 0% on the final keeps it.',
  );
});

it('uses a course’s own cutoffs when its syllabus differs', () => {
  const lenient = {
    ...math241,
    cutoffs: DEFAULT_CUTOFFS.map((c) => (c.letter === 'A-' ? { ...c, min: 88 } : c)),
  };
  expect(needFor(lenient, 'A-').needed).toBe(87.1); // (88 − 61.88) ÷ 0.3 = 87.07
});

it('handles a final that is the whole grade', () => {
  expect(needFor({ ...math241, finalWeightPercent: 100 }, 'A-').needed).toBe(90);
});

it('refuses numbers it can’t work with, in words', () => {
  expect(gradeProblem(math241)).toBeNull();
  expect(gradeProblem({ ...math241, course: ' ' })).toMatch(/Which course/);
  expect(gradeProblem({ ...math241, currentPercent: Number.NaN })).toMatch(/grade now/);
  expect(gradeProblem({ ...math241, finalWeightPercent: 0 })).toMatch(/1 to 100/);
  const tangled = DEFAULT_CUTOFFS.map((c) => (c.letter === 'B+' ? { ...c, min: 91 } : c));
  expect(gradeProblem({ ...math241, cutoffs: tangled })).toMatch(/less than the one above/);
});
