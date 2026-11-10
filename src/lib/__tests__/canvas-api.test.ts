import {
  applySubmissionStatuses,
  canvasOrigin,
  canvasStatusTag,
  fetchSubmissionStatuses,
  looksLikeCanvasToken,
  nextPageUrl,
  parsePlannerItems,
  type SubmissionStatus,
} from '@/lib/canvas-api';
import type { TodoItem } from '@/lib/todos';

// Monday, October 26, 2026, noon.
const now = new Date(2026, 9, 26, 12, 0);

/** Shaped like Canvas's GET /api/v1/planner/items. */
const plannerItems = [
  {
    plannable_id: 111,
    plannable_type: 'assignment',
    plannable: { title: 'MP3: Hangman' },
    submissions: { submitted: true, missing: false, excused: false, graded: false },
  },
  {
    plannable_id: 9001,
    plannable_type: 'quiz',
    plannable: { title: 'Quiz 4', assignment_id: 222 },
    submissions: { submitted: false, missing: true, excused: false },
  },
  {
    plannable_id: 77,
    plannable_type: 'discussion_topic',
    plannable: { title: 'Introduce yourself', assignment_id: null },
    submissions: false,
  },
  { plannable_id: 5, plannable_type: 'wiki_page', plannable: { title: 'Week 9 notes' } },
];

describe('parsePlannerItems', () => {
  it('reads assignments and quizzes by assignment ID and skips things with nothing to turn in', () => {
    expect(parsePlannerItems(plannerItems)).toEqual([
      { assignmentId: '111', submitted: true, missing: false, excused: false },
      { assignmentId: '222', submitted: false, missing: true, excused: false },
    ]);
  });

  it('refuses an answer that is not a list', () => {
    expect(() => parsePlannerItems({ errors: [] })).toThrow('expected shape');
  });
});

describe('canvasOrigin and looksLikeCanvasToken', () => {
  it("uses the feed link's school for the API", () => {
    expect(canvasOrigin('https://canvas.illinois.edu/feeds/calendars/user_AbC.ics')).toBe(
      'https://canvas.illinois.edu',
    );
    expect(canvasOrigin('http://canvas.illinois.edu/feeds/calendars/user_AbC.ics')).toBeNull();
  });

  it('accepts a pasted token and rejects other text', () => {
    expect(looksLikeCanvasToken(' 1234~AbCdEfGhIjKlMnOpQrStUvWxYz0123456789 ')).toBe(true);
    expect(looksLikeCanvasToken('my password')).toBe(false);
  });
});

describe('nextPageUrl', () => {
  it("follows Canvas's Link header", () => {
    expect(
      nextPageUrl(
        '<https://canvas.illinois.edu/api/v1/planner/items?page=1>; rel="current",<https://canvas.illinois.edu/api/v1/planner/items?page=2>; rel="next"',
      ),
    ).toBe('https://canvas.illinois.edu/api/v1/planner/items?page=2');
    expect(nextPageUrl('<https://x/api?page=1>; rel="current"')).toBeNull();
    expect(nextPageUrl(null)).toBeNull();
  });
});

function canvasTodo(id: string, canvasId: string, extra: Partial<TodoItem> = {}): TodoItem {
  return {
    id,
    title: id,
    dueAt: new Date(2026, 9, 27, 23, 59).toISOString(),
    done: false,
    createdAt: now.toISOString(),
    source: 'canvas',
    canvasId,
    ...extra,
  };
}

const statuses: SubmissionStatus[] = [
  { assignmentId: '111', submitted: true, missing: false, excused: false },
  { assignmentId: '222', submitted: false, missing: true, excused: false },
  { assignmentId: '333', submitted: false, missing: false, excused: false },
];

describe('applySubmissionStatuses', () => {
  it('checks off what you turned in and tags the rest', () => {
    const { todos, newlyChecked } = applySubmissionStatuses(
      [
        canvasTodo('MP3', 'event-assignment-111'),
        canvasTodo('Quiz 4', 'event-assignment-222'),
        canvasTodo('Reading', 'event-assignment-333'),
        canvasTodo('Midterm', 'event-calendar-event-444', { kind: 'exam' }),
      ],
      statuses,
    );
    expect(todos.map((todo) => [todo.id, todo.done, todo.canvasStatus])).toEqual([
      ['MP3', true, 'submitted'],
      ['Quiz 4', false, 'missing'],
      ['Reading', false, 'unsubmitted'],
      ['Midterm', false, undefined],
    ]);
    expect(newlyChecked.map((todo) => todo.id)).toEqual(['MP3']);
  });

  it('does not re-check something you unchecked after Canvas checked it', () => {
    const unchecked = canvasTodo('MP3', 'event-assignment-111', { checkedByCanvas: true });
    const { todos, newlyChecked } = applySubmissionStatuses([unchecked], statuses);
    expect([todos[0].done, newlyChecked]).toEqual([false, []]);
  });
});

describe('canvasStatusTag', () => {
  it('flags missing work, unsubmitted work due within 2 days, and turned-in work', () => {
    const tags = [
      canvasTodo('a', 'x', { canvasStatus: 'missing' }),
      canvasTodo('b', 'x', { canvasStatus: 'unsubmitted' }),
      canvasTodo('c', 'x', {
        canvasStatus: 'unsubmitted',
        dueAt: new Date(2026, 10, 5).toISOString(),
      }),
      canvasTodo('d', 'x', { canvasStatus: 'submitted', done: true }),
    ].map((todo) => canvasStatusTag(todo, now)?.label ?? null);
    expect(tags).toEqual(['Missing', 'Not submitted', null, 'Turned in']);
  });
});

describe('fetchSubmissionStatuses', () => {
  afterEach(() => jest.restoreAllMocks());

  const reply = (body: unknown, status = 200, link: string | null = null) =>
    ({
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
      headers: { get: (name: string) => (name === 'Link' ? link : null) },
    }) as unknown as Response;

  it('sends the token and reads every page', async () => {
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        reply(plannerItems.slice(0, 1), 200, '<https://canvas.illinois.edu/next>; rel="next"'),
      )
      .mockResolvedValueOnce(reply(plannerItems.slice(1)));
    const result = await fetchSubmissionStatuses('https://canvas.illinois.edu', 'tok~123', now);
    expect(result.map((status) => status.assignmentId)).toEqual(['111', '222']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [firstUrl, firstInit] = fetchMock.mock.calls[0];
    expect(String(firstUrl)).toContain('https://canvas.illinois.edu/api/v1/planner/items?');
    expect(firstInit?.headers).toEqual({ Authorization: 'Bearer tok~123' });
  });

  it('explains a rejected token', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(reply({}, 401));
    await expect(
      fetchSubmissionStatuses('https://canvas.illinois.edu', 'old~token', now),
    ).rejects.toThrow("didn't accept the access token");
  });
});
