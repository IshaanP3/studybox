/**
 * "What do I need on the final?": from your grade now, how much the final counts, and the
 * letter cutoffs, the score the final needs for each letter. Your grade now counts for the rest.
 */

export type LetterCutoff = { letter: string; min: number };

/** The usual cutoffs; a course whose syllabus differs (A- at 88, say) can change its own. */
export const DEFAULT_CUTOFFS: LetterCutoff[] = [
  { letter: 'A', min: 93 },
  { letter: 'A-', min: 90 },
  { letter: 'B+', min: 87 },
  { letter: 'B', min: 83 },
  { letter: 'B-', min: 80 },
  { letter: 'C+', min: 77 },
  { letter: 'C', min: 73 },
  { letter: 'C-', min: 70 },
  { letter: 'D+', min: 67 },
  { letter: 'D', min: 63 },
  { letter: 'D-', min: 60 },
];

export type CourseGrade = {
  course: string;
  /** Your grade in the course right now, before the final, like 88.4. */
  currentPercent: number;
  /** How much of the course grade the final is, like 30. */
  finalWeightPercent: number;
  /** The letter you're aiming for, like "A-". */
  goal: string;
  cutoffs: LetterCutoff[];
};

export type Need = {
  letter: string;
  min: number;
  /** The final score needed, rounded up to a tenth so it's never just short. */
  needed: number;
  status: 'locked-in' | 'reachable' | 'out-of-reach';
};

/** The exact score needed on the final to finish with `targetPercent`. */
export function neededOnFinal(
  currentPercent: number,
  finalWeightPercent: number,
  targetPercent: number,
): number {
  const weight = finalWeightPercent / 100;
  return (targetPercent - currentPercent * (1 - weight)) / weight;
}

const roundUpToTenth = (value: number) => Math.ceil(Math.round(value * 1000) / 100) / 10;

/** What the final needs for each letter from A down to C, best first. */
export function needsByLetter(grade: CourseGrade): Need[] {
  return grade.cutoffs
    .filter((cutoff) => cutoff.min >= 73)
    .map((cutoff) => {
      const exact = neededOnFinal(grade.currentPercent, grade.finalWeightPercent, cutoff.min);
      return {
        letter: cutoff.letter,
        min: cutoff.min,
        needed: roundUpToTenth(exact),
        status: exact <= 0 ? 'locked-in' : exact > 100 ? 'out-of-reach' : 'reachable',
      };
    });
}

/** The course grade you'd finish with from a given final score. */
export function finishingPercent(grade: CourseGrade, finalScore: number): number {
  const weight = grade.finalWeightPercent / 100;
  return grade.currentPercent * (1 - weight) + finalScore * weight;
}

/** One line for a letter: "You need 93.8% on the final for an A-." */
export function describeNeed(grade: CourseGrade, need: Need): string {
  const article = /^[AEFHILMNORSX]/.test(need.letter) ? 'an' : 'a';
  if (need.status === 'locked-in') {
    return `${article === 'an' ? 'An' : 'A'} ${need.letter} is locked in: even 0% on the final keeps it.`;
  }
  if (need.status === 'out-of-reach') {
    const best = Math.floor(finishingPercent(grade, 100) * 10) / 10;
    return `${article === 'an' ? 'An' : 'A'} ${need.letter} is out of reach: even 100% on the final gives ${best}%.`;
  }
  return `You need ${need.needed}% on the final for ${article} ${need.letter}.`;
}

/** What's wrong with what was typed, in words, or null when it can be worked out. */
export function gradeProblem(grade: CourseGrade): string | null {
  if (grade.course.trim() === '') {
    return 'Which course? Like "MATH 241".';
  }
  if (
    !Number.isFinite(grade.currentPercent) ||
    grade.currentPercent < 0 ||
    grade.currentPercent > 120
  ) {
    return 'Your grade now should be a percent, like 88.4.';
  }
  if (
    !Number.isFinite(grade.finalWeightPercent) ||
    grade.finalWeightPercent <= 0 ||
    grade.finalWeightPercent > 100
  ) {
    return 'How much the final counts should be from 1 to 100, like 30.';
  }
  const mins = grade.cutoffs.map((cutoff) => cutoff.min);
  if (mins.some((min, i) => i > 0 && min >= mins[i - 1])) {
    return 'Each letter has to need less than the one above it.';
  }
  if (!grade.cutoffs.some((cutoff) => cutoff.letter === grade.goal)) {
    return 'Pick the letter you want.';
  }
  return null;
}

/** The check used when saved courses are loaded: a damaged entry is skipped, not trusted. */
export function isCourseGrade(value: unknown): value is CourseGrade {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const grade = value as Record<string, unknown>;
  return (
    typeof grade.course === 'string' &&
    typeof grade.currentPercent === 'number' &&
    typeof grade.finalWeightPercent === 'number' &&
    typeof grade.goal === 'string' &&
    Array.isArray(grade.cutoffs) &&
    grade.cutoffs.every(
      (cutoff) =>
        typeof cutoff === 'object' &&
        cutoff !== null &&
        typeof (cutoff as LetterCutoff).letter === 'string' &&
        typeof (cutoff as LetterCutoff).min === 'number',
    )
  );
}
