import * as chrono from 'chrono-node';

export type QuickAddKind = 'assignment' | 'event';

/** What the app understood from a dictated or typed sentence, before Ishaan confirms it. */
export type QuickAddDraft = {
  kind: QuickAddKind;
  title: string;
  /** For an assignment, when it's due; for an event, when it starts. Null when no date was said. */
  date: Date | null;
  /** Whether a time of day was said, not just a day. */
  hasTime: boolean;
  /** Events only: when it ends. */
  end: Date | null;
  location: string;
};

// Words that mean "something to turn in" rather than "somewhere to be".
const ASSIGNMENT_WORDS =
  /\b(due|assignment|homework|hw|mp\s?\d*|essay|paper|problem set|pset|project|reading|read|submit|turn in|lab report|worksheet)\b/i;

// Lead-ins people say before the actual thing: "I have…", "remind me to…".
const FILLER_START =
  /^(i\s+have\s+(an?\s+)?|i've\s+got\s+(an?\s+)?|there's\s+(an?\s+)?|there\s+is\s+(an?\s+)?|add\s+(an?\s+)?|remind\s+me\s+(to\s+|about\s+)?|i\s+need\s+to\s+)/i;

const LOCATION = /\s+(?:at|in)\s+((?:the\s+)?[A-Z][\w&'.-]*(?:\s+[A-Z0-9][\w&'.-]*)*)\s*$/;

/** Default due time when only a day is said; most Canvas deadlines are at 11:59 PM. */
const DEFAULT_DUE_HOUR = 23;
const DEFAULT_DUE_MINUTE = 59;
const DEFAULT_EVENT_HOUR = 12;
const DEFAULT_EVENT_LENGTH_MS = 60 * 60 * 1000;

/**
 * Event names like "garba night" or "game night" right before a day ("…night Saturday 8pm")
 * make the date reader think "night Saturday" is a time. Swapping in a look-alike word stops it.
 */
function hideNightInEventNames(text: string): string {
  return text.replace(
    /\bnight(?=\s+(on\s+)?(mon|tue|wed|thu|fri|sat|sun|today|tomorrow|tonight|next|this)\w*)/gi,
    // Same length as "night", so positions found in this copy line up with the original text.
    'nihgt',
  );
}

/** "Lab 2 to 4" means 2 PM; nobody schedules a lab at 2 AM. Applies to hours 1–7 with no AM/PM. */
function assumeAfternoon(component: chrono.ParsedComponents | null | undefined): Date | null {
  if (!component) {
    return null;
  }
  const date = component.date();
  const hour = date.getHours();
  if (component.isCertain('hour') && !component.isCertain('meridiem') && hour >= 1 && hour <= 7) {
    date.setHours(hour + 12);
  }
  return date;
}

function tidyTitle(text: string): string {
  const title = text
    .replace(/\s+/g, ' ')
    .replace(/[\s,.;:-]+$/, '')
    .replace(/^[\s,.;:-]+/, '')
    .replace(FILLER_START, '')
    .replace(/\s+(is\s+)?(due|on|by)$/i, '')
    .trim();
  return title.charAt(0).toUpperCase() + title.slice(1);
}

/** Reads a sentence like "MP3 due Friday at 11:59 pm" or "CS 124 lab Thursday 2 to 4 at Siebel". */
export function parseQuickAdd(input: string, now: Date): QuickAddDraft {
  const text = input.trim();
  const [result] = chrono.parse(hideNightInEventNames(text), now, { forwardDate: true });
  let remaining =
    result === undefined
      ? text
      : `${text.slice(0, result.index)} ${text.slice(result.index + result.text.length)}`;

  let location = '';
  const locationMatch = LOCATION.exec(remaining.trim());
  if (locationMatch !== null) {
    location = locationMatch[1];
    remaining = remaining.trim().slice(0, locationMatch.index);
  }

  const kind: QuickAddKind =
    ASSIGNMENT_WORDS.test(input) || (result === undefined && location === '')
      ? 'assignment'
      : 'event';
  const hasTime = result?.start.isCertain('hour') ?? false;

  const date = assumeAfternoon(result?.start);
  if (date !== null && !hasTime) {
    if (kind === 'assignment') {
      date.setHours(DEFAULT_DUE_HOUR, DEFAULT_DUE_MINUTE, 0, 0);
    } else {
      date.setHours(DEFAULT_EVENT_HOUR, 0, 0, 0);
    }
  }
  let end = kind === 'event' ? assumeAfternoon(result?.end) : null;
  if (kind === 'event' && date !== null && (end === null || end <= date)) {
    end = new Date(date.getTime() + DEFAULT_EVENT_LENGTH_MS);
  }
  return { kind, title: tidyTitle(remaining), date, hasTime, end, location };
}

export type QuickAddErrors = Partial<Record<'title' | 'time', string>>;

/** What has to be fixed before saving; an empty object means it's ready. */
export function validateQuickAdd(draft: QuickAddDraft): QuickAddErrors {
  const errors: QuickAddErrors = {};
  if (draft.title.trim() === '') {
    errors.title = 'Give it a name, like "MP3" or "CS 124 lab".';
  }
  if (
    draft.kind === 'event' &&
    (draft.date === null || draft.end === null || draft.end <= draft.date)
  ) {
    errors.time = 'An event needs a start time and has to end after it starts.';
  }
  return errors;
}

/**
 * Reads a note that may list several things, one per line or separated by ";" or "also".
 * Plain "and" isn't used to split, since it often belongs to a title ("Research and Writing").
 */
export function parseQuickAddMany(input: string, now: Date): QuickAddDraft[] {
  const parts = input
    .split(/\n|;|\s+also\s+|\s+and then\s+/i)
    .map((part) => part.trim())
    .filter((part) => part !== '');
  return (parts.length === 0 ? [input] : parts).map((part) => parseQuickAdd(part, now));
}
