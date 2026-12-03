import { z } from 'zod';

import type { EventGroup, ImportedEvent } from '@/lib/class-import';
import { WORK_KINDS, type WorkKind } from '@/lib/estimates';
import {
  formatClockTime,
  formatDays,
  formatLongDate,
  formatMinutesOfDay,
  formatShortDate,
} from '@/lib/format';
import {
  draftFromReading,
  NOTE_READING_LIST_JSON_SCHEMA,
  NoteReadingListSchema,
} from '@/lib/note-reading';
import type { QuickAddDraft } from '@/lib/quick-add';
import type { ClassMeeting } from '@/lib/schedule';
import type { TodoItem } from '@/lib/todos';

const INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';
/** Free of charge on the Gemini API free tier, for both text and images. */
const MODEL = 'gemini-3.5-flash-lite';

type InteractionInput =
  { type: 'text'; text: string } | { type: 'image'; data: string; mime_type: string };

type InteractionResponse = {
  steps?: { type?: string; content?: { type?: string; text?: string }[] }[];
  error?: { message?: string };
};

/** A single note or photo rarely has more than this; it also keeps the review list short. */
const MAX_ITEMS = 10;

const INSTRUCTIONS = `You turn a note or photo from a University of Illinois Urbana-Champaign student into clean to-dos and calendar events. A note can mention several separate things ("MP3 due Friday and CS 124 lab Thursday 2 to 4"); list each one as its own item, in the order mentioned. Don't split one thing into several items.

Notes often come from speech recognition, so fix misheard words: "ill eye neigh" is "Illini", "sea if" is "CIF", "see ess one twenty four" is "CS 124". When the note sounds like one of the student's own classes or buildings (listed below), use that exact name. Campus places include the Illini Union, CIF (Campus Instructional Facility), Siebel Center, Grainger Library, Altgeld Hall, Foellinger Auditorium, Lincoln Hall, ISR, LAR, PAR, FAR, the ARC, and CRCE.

kind is "todo" for something to finish or turn in (homework, an MP, an essay, a reading, anything "due"), and "event" for somewhere to be at a time (a class, lab, meeting, practice, exam, or social event).

title is a short clean label in title case, without the date, time, or place. Drop filler like "I have" or "remind me to".

Resolve words like "tomorrow" or "Friday" against the current date below. A weekday means the next time that day comes, and if it is today, it means today (unless the time given has already passed). Times are 24-hour HH:MM; a time from 1 to 7 with no AM or PM is in the afternoon. Use null for anything not given. Never invent a time or place.`;

function context(now: Date, classes: ClassMeeting[]): string {
  const classList =
    classes.length === 0
      ? 'none saved'
      : classes.map((meeting) => `${meeting.name} (${meeting.building})`).join('; ');
  return `Current date and time: ${formatLongDate(now)}, ${now.getFullYear()}, ${formatClockTime(now)}.\nThe student's classes: ${classList}.`;
}

/** Sends one request to Gemini, asking for JSON in `schema`, and returns the parsed answer. */
async function askGeminiJson(
  input: InteractionInput[],
  schema: object,
  apiKey: string,
): Promise<unknown> {
  const response = await fetch(INTERACTIONS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      model: MODEL,
      input,
      response_format: { type: 'text', mime_type: 'application/json', schema },
    }),
  });
  const data = (await response.json().catch(() => ({}))) as InteractionResponse;
  if (response.status === 429) {
    throw new Error("Gemini's free daily limit is used up. Try again later.");
  }
  if (!response.ok) {
    throw new Error(data.error?.message ?? `Gemini returned status ${response.status}.`);
  }
  const text = data.steps
    ?.filter((step) => step.type === 'model_output')
    .flatMap((step) => step.content ?? [])
    .find((part) => part.type === 'text')?.text;
  try {
    return JSON.parse(text ?? '');
  } catch {
    return null; // Callers treat this like an answer in the wrong shape.
  }
}

/** Asks Gemini to read a note or photo and returns it as a checked draft. */
async function askGemini(input: InteractionInput[], apiKey: string): Promise<QuickAddDraft[]> {
  const reading = NoteReadingListSchema.safeParse(
    await askGeminiJson(input, NOTE_READING_LIST_JSON_SCHEMA, apiKey),
  );
  if (!reading.success || reading.data.items.length === 0) {
    throw new Error("Gemini's answer didn't make sense. Try saying it another way.");
  }
  return reading.data.items.slice(0, MAX_ITEMS).map(draftFromReading);
}

/** Cleans up a typed or spoken note into one or more to-dos and events. */
export function readNoteWithGemini(
  note: string,
  now: Date,
  classes: ClassMeeting[],
  apiKey: string,
): Promise<QuickAddDraft[]> {
  return askGemini(
    [{ type: 'text', text: `${INSTRUCTIONS}\n\n${context(now, classes)}\n\nNote: ${note}` }],
    apiKey,
  );
}

/** Reads a photo of a flyer, syllabus, or whiteboard and pulls out its to-dos and events. */
export function readPhotoWithGemini(
  photoBase64: string,
  mimeType: string,
  now: Date,
  classes: ClassMeeting[],
  apiKey: string,
): Promise<QuickAddDraft[]> {
  // Google recommends putting the text before the image when sending one image.
  return askGemini(
    [
      {
        type: 'text',
        text: `${INSTRUCTIONS}\n\n${context(now, classes)}\n\nRead the text in this photo and list every upcoming to-do or event it mentions.`,
      },
      { type: 'image', data: photoBase64, mime_type: mimeType },
    ],
    apiKey,
  );
}

// ---- Sorting calendar events into classes, exams, assignments, and everything else ----

/** Keeps a single request small; anything past this is sorted with the keyword rules. */
const MAX_EVENTS_FOR_GEMINI = 150;

const SORT_INSTRUCTIONS = `A University of Illinois Urbana-Champaign student is importing their calendar into a planner. Sort each numbered calendar event into one category:
- "class": a regular class meeting that repeats every week, like a lecture, lab, discussion, or section.
- "exam": a one-time exam, midterm, quiz, test, or final. "MT" means midterm. A project, presentation, review session, or paper is not an exam.
- "assignment": something to finish or turn in, like homework, an MP, an essay, or anything "due".
- "other": everything else, such as social events, clubs, work shifts, reminders, office hours, and study sessions.

Also give each a clean name: keep the course code (like "CS 124"), expand abbreviations ("MT" becomes "Midterm"), and drop section codes like "AL1" and course titles after a dash, so "CS 124 AL1 - Intro to Computer Science I" becomes "CS 124 Lecture" and "CS 124 MT 1" becomes "CS 124 Midterm 1". Keep non-school names as they are.

Answer for every event number.`;

const SortAnswerSchema = z.object({
  events: z.array(
    z.object({
      index: z.number().int(),
      category: z.enum(['class', 'exam', 'assignment', 'other']),
      name: z.string(),
    }),
  ),
});

const SORT_ANSWER_JSON_SCHEMA = {
  type: 'object',
  properties: {
    events: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          index: { type: 'integer' },
          category: { type: 'string', enum: ['class', 'exam', 'assignment', 'other'] },
          name: { type: 'string' },
        },
        required: ['index', 'category', 'name'],
      },
    },
  },
  required: ['events'],
} as const;

/** One line per event, like '3. "CS 124 MT" at Foellinger Auditorium, once on Tue, Oct 20, 7:00 PM'. */
export function describeEventForSorting(group: EventGroup, index: number): string {
  const place = group.building === '' ? 'no location' : `at ${group.building}`;
  const weekly = group.repeats || group.occurrences > 1;
  const when = weekly
    ? `weekly on ${formatDays(group.days)} at ${formatMinutesOfDay(group.startMinutes)}`
    : `once on ${formatShortDate(group.nextStart)}, ${formatClockTime(group.nextStart)}`;
  return `${index}. "${group.title}" ${place}, ${when}`;
}

/**
 * Sorts calendar events with Gemini. Any event Gemini skips or answers strangely keeps the
 * category from `fallback` (the keyword rules), so the result always covers every event.
 */
export async function sortEventsWithGemini(
  fallback: ImportedEvent[],
  apiKey: string,
): Promise<ImportedEvent[]> {
  const toAsk = fallback.slice(0, MAX_EVENTS_FOR_GEMINI);
  const list = toAsk.map((event, index) => describeEventForSorting(event, index)).join('\n');
  const answer = SortAnswerSchema.safeParse(
    await askGeminiJson(
      [{ type: 'text', text: `${SORT_INSTRUCTIONS}\n\n${list}` }],
      SORT_ANSWER_JSON_SCHEMA,
      apiKey,
    ),
  );
  if (!answer.success) {
    throw new Error("Gemini's answer didn't make sense.");
  }
  const byIndex = new Map(answer.data.events.map((sorted) => [sorted.index, sorted]));
  return fallback.map((event, index) => {
    const sorted = byIndex.get(index);
    return sorted === undefined || sorted.name.trim() === ''
      ? event
      : { ...event, category: sorted.category, name: sorted.name.trim() };
  });
}

// ---- Guessing what kind of work each to-do is and how long it takes ----

/** Keeps one request small; the rest wait for the next round. */
const MAX_TODOS_FOR_GEMINI = 40;
/** Guesses outside this range (in minutes) are clamped. */
const GUESS_RANGE = { min: 15, max: 600 };

const WORKLOAD_INSTRUCTIONS = `A University of Illinois Urbana-Champaign student is planning when to do their homework. For each numbered to-do, give:
- kind: "mp" (a CS machine problem), "homework" (problem sets, PrairieLearn, worksheets, online homework), "reading", "quiz" (an online quiz to take), "essay" (essays, papers, written responses), "project", "lab" (a lab or lab report), "exam" (an in-person exam, midterm, or final to study for; every item marked "exam on" is one), or "other".
- minutes: about how many minutes in total a typical student spends on it, as a whole number. For an exam, that's total study time beforehand. Think about the course and how big the item sounds: a CS 124 MP is a few hours, a short reading response is under an hour, a final project is many hours, a midterm takes several hours of studying, and a final takes more. Stay between ${GUESS_RANGE.min} and ${GUESS_RANGE.max}.

Answer for every to-do number.`;

const WorkloadAnswerSchema = z.object({
  todos: z.array(
    z.object({
      index: z.number().int(),
      kind: z.enum(WORK_KINDS),
      minutes: z.number(),
    }),
  ),
});

const WORKLOAD_ANSWER_JSON_SCHEMA = {
  type: 'object',
  properties: {
    todos: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          index: { type: 'integer' },
          kind: { type: 'string', enum: [...WORK_KINDS] },
          minutes: { type: 'integer' },
        },
        required: ['index', 'kind', 'minutes'],
      },
    },
  },
  required: ['todos'],
} as const;

export type WorkloadGuess = { id: string; kind: WorkKind; minutes: number };

/**
 * Asks Gemini what kind of work each to-do is and how long it usually takes. To-dos Gemini
 * skips are left out of the answer, so they're asked again next time.
 */
export async function guessWorkloadWithGemini(
  todos: Pick<TodoItem, 'id' | 'title' | 'course' | 'dueAt' | 'kind'>[],
  apiKey: string,
): Promise<WorkloadGuess[]> {
  const toAsk = todos.slice(0, MAX_TODOS_FOR_GEMINI);
  const list = toAsk
    .map((todo, index) => {
      const course = todo.course ? ` (${todo.course})` : '';
      const when = todo.kind === 'exam' ? 'exam on' : 'due';
      const due = todo.dueAt === null ? '' : `, ${when} ${formatShortDate(new Date(todo.dueAt))}`;
      return `${index}. "${todo.title}"${course}${due}`;
    })
    .join('\n');
  const answer = WorkloadAnswerSchema.safeParse(
    await askGeminiJson(
      [{ type: 'text', text: `${WORKLOAD_INSTRUCTIONS}\n\n${list}` }],
      WORKLOAD_ANSWER_JSON_SCHEMA,
      apiKey,
    ),
  );
  if (!answer.success) {
    throw new Error("Gemini's answer didn't make sense.");
  }
  return answer.data.todos.flatMap(({ index, kind, minutes }) => {
    const todo = toAsk[index];
    if (todo === undefined || !Number.isFinite(minutes)) {
      return [];
    }
    const clamped = Math.min(GUESS_RANGE.max, Math.max(GUESS_RANGE.min, Math.round(minutes)));
    return [{ id: todo.id, kind, minutes: clamped }];
  });
}
