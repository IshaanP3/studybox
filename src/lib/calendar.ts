import { addDays, type ClassMeeting, startOfDay } from '@/lib/schedule';

/** The hours the calendar shows; classes outside them are pinned to the edges. */
export const CALENDAR_START_HOUR = 7;
export const CALENDAR_END_HOUR = 22;

/**
 * Course colors: blues, teals, gold, and sand, kept clear of the colors with a job (orange for
 * actions and key times, red for problems, green for done). Darker for light mode, brighter for
 * dark mode, so labels stay readable on the glass cards in both.
 */
export const COURSE_PALETTE = {
  light: ['#1E6FC4', '#0B8582', '#8C6D00', '#0B7FA0', '#3E5BC2', '#776538'],
  dark: ['#5CB3FF', '#3CCFC9', '#EBC54A', '#5AD2EE', '#8FA8FF', '#D9C394'],
} as const;

/** A block on the calendar, with which side-by-side column it sits in when classes overlap. */
export type PlacedBlock = {
  meeting: ClassMeeting;
  /** 0-based column among overlapping blocks, and how many columns that overlap needs. */
  column: number;
  columns: number;
};

/**
 * What a course color is keyed on: the course code from the start of a class or course name
 * ("CS 124 Lecture", "cs124", and "CS  124" are all "CS124"), or the whole name when there's no
 * code, like "ARC".
 */
export function courseKey(name: string): string {
  const code = /^\s*([A-Za-z]{2,5})\s*(\d{3})/.exec(name);
  return code === null ? name.trim().toLowerCase() : `${code[1]}${code[2]}`.toUpperCase();
}

/** The same course always gets the same color, on every screen. */
export function courseColor(name: string, scheme: 'light' | 'dark'): string {
  let hash = 0;
  for (const character of courseKey(name)) {
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  }
  const palette = COURSE_PALETTE[scheme];
  return palette[hash % palette.length];
}

/** Vertical position and height of a block, as fractions of the visible hours (0 to 1). */
export function blockSpan(meeting: Pick<ClassMeeting, 'startMinutes' | 'endMinutes'>): {
  top: number;
  height: number;
} {
  const first = CALENDAR_START_HOUR * 60;
  const total = (CALENDAR_END_HOUR - CALENDAR_START_HOUR) * 60;
  const clamp = (minutes: number) => Math.min(Math.max(minutes - first, 0), total);
  const top = clamp(meeting.startMinutes);
  const bottom = clamp(meeting.endMinutes);
  return { top: top / total, height: Math.max(bottom - top, 15) / total };
}

/**
 * Places a day's blocks so overlapping ones sit side by side: each block takes the first free
 * column, and every block in a group of overlapping ones shares that group's column count.
 */
export function layoutDay(meetings: ClassMeeting[]): PlacedBlock[] {
  const sorted = [...meetings].sort(
    (a, b) => a.startMinutes - b.startMinutes || b.endMinutes - a.endMinutes,
  );
  const placed: PlacedBlock[] = [];
  let group: PlacedBlock[] = [];
  let groupEnd = -1;
  let columnEnds: number[] = [];

  const finishGroup = () => {
    for (const block of group) {
      block.columns = columnEnds.length;
    }
    group = [];
    columnEnds = [];
  };

  for (const meeting of sorted) {
    if (meeting.startMinutes >= groupEnd) {
      finishGroup();
    }
    let column = columnEnds.findIndex((end) => end <= meeting.startMinutes);
    if (column === -1) {
      column = columnEnds.length;
      columnEnds.push(meeting.endMinutes);
    } else {
      columnEnds[column] = meeting.endMinutes;
    }
    const block = { meeting, column, columns: 1 };
    group.push(block);
    placed.push(block);
    groupEnd = Math.max(groupEnd, meeting.endMinutes);
  }
  finishGroup();
  return placed;
}

/** The Monday on or before a date, so weeks run Monday to Sunday like a school week. */
export function startOfWeek(date: Date): Date {
  const day = startOfDay(date);
  const daysSinceMonday = (day.getDay() + 6) % 7;
  return addDays(day, -daysSinceMonday);
}
