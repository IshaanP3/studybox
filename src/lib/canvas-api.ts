import { addDays } from '@/lib/schedule';
import type { TodoItem } from '@/lib/todos';

/** What Canvas says about one assignment you have to turn in. */
export type SubmissionStatus = {
  /** Canvas's assignment ID, as in the feed's "event-assignment-123". */
  assignmentId: string;
  submitted: boolean;
  missing: boolean;
  excused: boolean;
};

/** How a to-do stands in Canvas, shown as a tag on the To-Do list. */
export type CanvasStatus = 'submitted' | 'missing' | 'unsubmitted' | 'excused';

/** Work due up to two weeks ago (to catch late turn-ins) through a semester out. */
const PAST_DAYS = 14;
const AHEAD_DAYS = 120;
/** Canvas returns a page at a time; a semester of work fits in a few. */
const PER_PAGE = 100;
const MAX_PAGES = 5;

/** "https://canvas.illinois.edu" from the Calendar Feed link, so the API goes to the same school. */
export function canvasOrigin(feedUrl: string): string | null {
  try {
    const url = new URL(feedUrl.trim());
    return url.protocol === 'https:' ? url.origin : null;
  } catch {
    return null;
  }
}

/** A token looks like "1234~AbC…": letters, digits, and "~", with no spaces. */
export function looksLikeCanvasToken(text: string): boolean {
  return /^[A-Za-z0-9~]{20,}$/.test(text.trim());
}

type PlannerItem = {
  plannable_id?: number | string;
  plannable_type?: string;
  plannable?: { assignment_id?: number | string | null };
  submissions?:
    false | { submitted?: boolean; missing?: boolean; excused?: boolean; graded?: boolean };
};

/**
 * Reads Canvas Planner items. Assignments use their own ID; quizzes and graded discussions
 * point to their assignment, which is the ID the calendar feed uses. Items with nothing to turn
 * in (pages, announcements, ungraded discussions) are left out.
 */
export function parsePlannerItems(items: unknown): SubmissionStatus[] {
  if (!Array.isArray(items)) {
    throw new Error("Canvas's answer didn't come back in the expected shape.");
  }
  return (items as PlannerItem[]).flatMap((item) => {
    const submissions = item.submissions;
    if (submissions === undefined || submissions === false) {
      return [];
    }
    const id =
      item.plannable_type === 'assignment' ? item.plannable_id : item.plannable?.assignment_id;
    if (id === undefined || id === null) {
      return [];
    }
    return [
      {
        assignmentId: String(id),
        submitted: submissions.submitted === true,
        missing: submissions.missing === true,
        excused: submissions.excused === true,
      },
    ];
  });
}

/** The next page from Canvas's Link header, if there is one. */
export function nextPageUrl(linkHeader: string | null): string | null {
  const next = linkHeader
    ?.split(',')
    .map((part) => /<([^>]+)>;\s*rel="next"/.exec(part.trim()))
    .find((match) => match !== null);
  return next?.[1] ?? null;
}

/** Downloads your submission status for everything due from two weeks ago to a semester out. */
export async function fetchSubmissionStatuses(
  origin: string,
  token: string,
  now: Date,
): Promise<SubmissionStatus[]> {
  const query = new URLSearchParams({
    start_date: addDays(now, -PAST_DAYS).toISOString(),
    end_date: addDays(now, AHEAD_DAYS).toISOString(),
    per_page: String(PER_PAGE),
  });
  let url: string | null = `${origin}/api/v1/planner/items?${query.toString()}`;
  const statuses: SubmissionStatus[] = [];
  for (let page = 0; url !== null && page < MAX_PAGES; page++) {
    let response: Response;
    try {
      response = await fetch(url, { headers: { Authorization: `Bearer ${token.trim()}` } });
    } catch {
      throw new Error("Couldn't reach Canvas to check submissions.");
    }
    if (response.status === 401) {
      throw new Error(
        "Canvas didn't accept the access token. Make a new one in Canvas → Account → Settings.",
      );
    }
    if (!response.ok) {
      throw new Error(`Canvas returned status ${response.status} when checking submissions.`);
    }
    statuses.push(...parsePlannerItems(await response.json()));
    url = nextPageUrl(response.headers.get('Link'));
  }
  return statuses;
}

/** "123" from a feed ID like "event-assignment-123", or null for other calendar items. */
function assignmentIdOf(todo: TodoItem): string | null {
  return /^event-assignment-(\d+)$/.exec(todo.canvasId ?? '')?.[1] ?? null;
}

export type SubmissionMergeResult = {
  todos: TodoItem[];
  /** To-dos just checked off because Canvas shows them turned in. */
  newlyChecked: TodoItem[];
};

/**
 * Tags each Canvas to-do with its status and checks off work you've turned in (or were
 * excused from). A to-do is checked off by Canvas only once, so if you uncheck it, it stays
 * unchecked.
 */
export function applySubmissionStatuses(
  todos: TodoItem[],
  statuses: SubmissionStatus[],
): SubmissionMergeResult {
  const byId = new Map(statuses.map((status) => [status.assignmentId, status]));
  const newlyChecked: TodoItem[] = [];
  const updated = todos.map((todo) => {
    const id = assignmentIdOf(todo);
    const status = id === null ? undefined : byId.get(id);
    if (status === undefined) {
      return todo;
    }
    const canvasStatus: CanvasStatus = status.excused
      ? 'excused'
      : status.submitted
        ? 'submitted'
        : status.missing
          ? 'missing'
          : 'unsubmitted';
    const turnedIn = canvasStatus === 'submitted' || canvasStatus === 'excused';
    if (turnedIn && !todo.done && !todo.checkedByCanvas) {
      const checked = { ...todo, canvasStatus, done: true, checkedByCanvas: true };
      newlyChecked.push(checked);
      return checked;
    }
    return { ...todo, canvasStatus };
  });
  return { todos: updated, newlyChecked };
}

/** "Not submitted" shows for unsubmitted work due within this long. */
const DUE_SOON_MS = 2 * 24 * 60 * 60_000;

/** A short tag for a to-do's Canvas status, or null when there's nothing worth saying. */
export function canvasStatusTag(
  todo: TodoItem,
  now: Date,
): { label: string; tone: 'danger' | 'neutral' | 'success' } | null {
  if (todo.canvasStatus === 'missing' && !todo.done) {
    return { label: 'Missing', tone: 'danger' };
  }
  if (todo.canvasStatus === 'unsubmitted' && !todo.done && todo.dueAt !== null) {
    const untilDue = new Date(todo.dueAt).getTime() - now.getTime();
    return untilDue > 0 && untilDue <= DUE_SOON_MS
      ? { label: 'Not submitted', tone: 'neutral' }
      : null;
  }
  if (todo.canvasStatus === 'submitted' && todo.done) {
    return { label: 'Turned in', tone: 'success' };
  }
  return null;
}
