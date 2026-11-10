import type { TodoItem } from '@/lib/todos';

/** Kinds of schoolwork, each with its own time guess. For an exam, the time is studying. */
export const WORK_KINDS = [
  'mp',
  'homework',
  'reading',
  'quiz',
  'essay',
  'project',
  'lab',
  'exam',
  'other',
] as const;
export type WorkKind = (typeof WORK_KINDS)[number];

/** How each kind is named in the app: "guess for MPs", "learned from 1 CS 124 MP". */
export const KIND_NAMES: Record<WorkKind, { one: string; many: string }> = {
  mp: { one: 'MP', many: 'MPs' },
  homework: { one: 'homework', many: 'homework' },
  reading: { one: 'reading', many: 'readings' },
  quiz: { one: 'quiz', many: 'quizzes' },
  essay: { one: 'essay', many: 'essays' },
  project: { one: 'project', many: 'projects' },
  lab: { one: 'lab', many: 'labs' },
  exam: { one: 'exam', many: 'exams' },
  other: { one: 'task', many: 'tasks' },
};

/** Starting guesses, in minutes, for when Gemini hasn't guessed an item (or can't). */
export const DEFAULT_MINUTES: Record<WorkKind, number> = {
  mp: 180,
  homework: 90,
  reading: 60,
  quiz: 60,
  essay: 180,
  project: 240,
  lab: 120,
  exam: 360,
  other: 120,
};

/** Study time for an exam Gemini hasn't guessed, by how big the exam sounds. */
const EXAM_STUDY_MINUTES = [
  { words: /\bfinal\b/i, minutes: 600 },
  { words: /\bquiz\b/i, minutes: 120 },
];

/** The choices offered after checking something off, in minutes (the last means "or more"). */
export const TIME_TAKEN_CHOICES = [30, 60, 120, 180, 240] as const;
/** The choices offered after an exam, for how long you studied. */
export const STUDY_TIME_CHOICES = [60, 120, 240, 360, 480] as const;

/** Sessions are at most this long, so long work is spread over several sittings. */
export const MAX_SESSION_MINUTES = 120;
/** Guesses are rounded to the quarter hour and never shorter than half an hour. */
const ROUND_MINUTES = 15;
const MIN_MINUTES = 30;
/** Only the most recent logged times count, so the guess follows how you work now. */
const RECENT_SAMPLES = 5;

// Checked in order, so "Reading Response" is a reading and "Lab Report" is a lab.
const KEYWORD_RULES: [WorkKind, RegExp][] = [
  ['mp', /\bmp\s?\d+\b|\bmachine problem\b/i],
  ['quiz', /\b(quiz|exam|midterm|test)\b/i],
  ['reading', /\b(read|reading|chapter|ch\.?\s?\d+)\b/i],
  ['lab', /\blab\b/i],
  ['project', /\bproject\b/i],
  ['essay', /\b(essay|paper|draft|reflection|response|write-?up)\b/i],
  ['homework', /\b(hw|homework|problem set|pset|worksheet|assignment|prairielearn)\b/i],
];

/** The keyword-rule kind for a title, used until Gemini has sorted it (or if it can't). */
export function kindFromKeywords(title: string): WorkKind {
  return KEYWORD_RULES.find(([, words]) => words.test(title))?.[0] ?? 'other';
}

export function workKindOf(todo: Pick<TodoItem, 'title' | 'workKind' | 'kind'>): WorkKind {
  if (todo.kind === 'exam') {
    return 'exam';
  }
  return todo.workKind ?? kindFromKeywords(todo.title);
}

export type Estimate = {
  minutes: number;
  kind: WorkKind;
  /** "guess": the starting guess; "course": learned from this course; "kind": from this kind. */
  basis: 'guess' | 'course' | 'kind';
  /** How many logged times the estimate learned from. */
  samples: number;
};

/** Gemini's guess for this item when it has one, otherwise the usual guess for its kind. */
export function startingGuess(
  todo: Pick<TodoItem, 'title' | 'workKind' | 'kind' | 'guessMinutes'>,
): number {
  if (todo.guessMinutes !== undefined) {
    return todo.guessMinutes;
  }
  const kind = workKindOf(todo);
  if (kind === 'exam') {
    return (
      EXAM_STUDY_MINUTES.find(({ words }) => words.test(todo.title))?.minutes ??
      DEFAULT_MINUTES.exam
    );
  }
  return DEFAULT_MINUTES[kind];
}

function sameCourse(a: string | undefined, b: string | undefined): boolean {
  return (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();
}

/**
 * How long a to-do will probably take. It starts from Gemini's guess for that item (or the
 * guess for its kind) and learns from times you logged: how much longer or shorter than the
 * guess similar work really took. "Similar" means the same kind in the same course when there
 * are any (CS 124 MPs), otherwise that kind in any course. The starting guess counts as one
 * more logged time, so each new time moves the estimate part of the way toward how you work.
 */
export function estimateFor(todo: TodoItem, todos: TodoItem[]): Estimate {
  const kind = workKindOf(todo);
  const logged = todos
    .filter(
      (other) =>
        other.id !== todo.id && other.minutesTaken !== undefined && workKindOf(other) === kind,
    )
    .sort((a, b) => (a.dueAt ?? a.createdAt).localeCompare(b.dueAt ?? b.createdAt));
  const fromCourse = todo.course?.trim()
    ? logged.filter((other) => sameCourse(other.course, todo.course))
    : [];
  const samples = (fromCourse.length > 0 ? fromCourse : logged).slice(-RECENT_SAMPLES);
  const ratios = samples.map((other) => (other.minutesTaken ?? 0) / startingGuess(other));
  const averageRatio = (1 + ratios.reduce((sum, ratio) => sum + ratio, 0)) / (ratios.length + 1);
  const minutes = startingGuess(todo) * averageRatio;
  return {
    minutes: Math.max(MIN_MINUTES, Math.round(minutes / ROUND_MINUTES) * ROUND_MINUTES),
    kind,
    basis: samples.length === 0 ? 'guess' : fromCourse.length > 0 ? 'course' : 'kind',
    samples: samples.length,
  };
}

/**
 * Splits work into sittings of up to 2 hours: 3 h becomes 2 h + 1 h. A leftover shorter than
 * half an hour joins the last sitting instead of becoming its own.
 */
export function splitIntoSessions(minutes: number): number[] {
  const sessions: number[] = [];
  let left = minutes;
  while (left > 0) {
    const next = Math.min(left, MAX_SESSION_MINUTES);
    if (next < MIN_MINUTES && sessions.length > 0) {
      sessions[sessions.length - 1] += next;
    } else {
      sessions.push(next);
    }
    left -= next;
  }
  return sessions;
}

/** Where an estimate came from: "Gemini's guess", "learned from 2 CS 124 MPs", and so on. */
export function describeEstimate(estimate: Estimate, todo: TodoItem): string {
  const names = KIND_NAMES[estimate.kind];
  const kindName = estimate.samples === 1 ? names.one : names.many;
  switch (estimate.basis) {
    case 'guess':
      return todo.guessMinutes !== undefined ? 'Gemini’s guess' : `usual time for ${names.many}`;
    case 'course':
      return `learned from ${estimate.samples} ${todo.course?.trim()} ${kindName}`;
    case 'kind':
      return `learned from ${estimate.samples} ${kindName}`;
  }
}
