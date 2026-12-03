import { defaultExamMinutes, looksLikeExam } from '@/lib/class-import';
import { z } from 'zod';

import type { QuickAddDraft } from '@/lib/quick-add';

const ONE_HOUR_MS = 60 * 60 * 1000;

/** What the AI model answers with after reading a note or photo. */
export const NoteReadingSchema = z.object({
  kind: z.enum(['todo', 'event']),
  title: z.string(),
  /** "YYYY-MM-DD", or null when no day was given. */
  date: z.string().nullable(),
  /** 24-hour "HH:MM", or null when no time was given. */
  start_time: z.string().nullable(),
  end_time: z.string().nullable(),
  location: z.string().nullable(),
});

export type NoteReading = z.infer<typeof NoteReadingSchema>;

/** The same shape as JSON Schema, in the subset Gemini accepts. */
export const NOTE_READING_JSON_SCHEMA = {
  type: 'object',
  properties: {
    kind: {
      type: 'string',
      enum: ['todo', 'event'],
      description: '"todo" for something to finish or turn in; "event" for somewhere to be.',
    },
    title: { type: 'string', description: 'Short clean label, without date, time, or place.' },
    date: { type: ['string', 'null'], description: 'YYYY-MM-DD, or null if no day was given.' },
    start_time: { type: ['string', 'null'], description: '24-hour HH:MM, or null.' },
    end_time: { type: ['string', 'null'], description: '24-hour HH:MM, or null.' },
    location: { type: ['string', 'null'], description: 'Place name, or null.' },
  },
  required: ['kind', 'title', 'date', 'start_time', 'end_time', 'location'],
  additionalProperties: false,
} as const;

/** "2026-10-09" plus "23:59" as a local date-time; null if either piece is malformed. */
function localDateTime(date: string, time: string): Date | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const timeMatch = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (dateMatch === null || timeMatch === null) {
    return null;
  }
  const [, year, month, day] = dateMatch;
  const result = new Date(+year, +month - 1, +day, +timeMatch[1], +timeMatch[2]);
  return Number.isNaN(result.getTime()) ? null : result;
}

/** Converts the model's answer into the draft the review screen shows, filling in sensible times. */
export function draftFromReading(reading: NoteReading): QuickAddDraft {
  // Gemini files exams under "event"; the same rule as typing decides which ones are exams.
  const kind =
    reading.kind === 'todo' ? 'assignment' : looksLikeExam(reading.title) ? 'exam' : 'event';
  const hasTime = reading.start_time !== null;
  // Most deadlines are at 11:59 PM; an event with no time starts at noon until it's edited.
  const defaultTime = kind === 'assignment' ? '23:59' : '12:00';
  const date =
    reading.date === null ? null : localDateTime(reading.date, reading.start_time ?? defaultTime);
  let end: Date | null = null;
  if (kind !== 'assignment' && date !== null) {
    end =
      reading.date !== null && reading.end_time !== null
        ? localDateTime(reading.date, reading.end_time)
        : null;
    if (end === null || end <= date) {
      end = new Date(
        date.getTime() +
          (kind === 'exam' ? defaultExamMinutes(reading.title) * 60 * 1000 : ONE_HOUR_MS),
      );
    }
  }
  return {
    kind,
    title: reading.title.trim(),
    date,
    hasTime,
    end,
    location: reading.location?.trim() ?? '',
  };
}

/** A note can mention several things ("MP3 due Friday and lab Thursday 2 to 4"). */
export const NoteReadingListSchema = z.object({ items: z.array(NoteReadingSchema) });

export const NOTE_READING_LIST_JSON_SCHEMA = {
  type: 'object',
  properties: { items: { type: 'array', items: NOTE_READING_JSON_SCHEMA } },
  required: ['items'],
} as const;
