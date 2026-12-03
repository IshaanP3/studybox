import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react';

import { fetchCanvasFeed, mergeCanvasItems } from '@/lib/canvas';
import { applySubmissionStatuses, canvasOrigin, fetchSubmissionStatuses } from '@/lib/canvas-api';
import { loadCanvasToken, removeCanvasToken, saveCanvasToken } from '@/lib/canvas-token';
import { guessWorkloadWithGemini } from '@/lib/gemini';
import { loadTodos, saveTodos } from '@/lib/storage';
import { removeDuplicateTodos, type StudySessionRecord, type TodoItem } from '@/lib/todos';
import { useAppMode } from '@/state/app-mode-context';
import { usePlanner } from '@/state/planner-context';

type TodoState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; todos: TodoItem[] };

/** What's needed to add a to-do; exams also carry a place and end time. */
export type NewTodo = {
  title: string;
  dueAt: Date | null;
  kind?: 'task' | 'exam';
  location?: string;
  endsAt?: Date | null;
};

/** Whether submissions were checked with the access token on the last sync. */
export type SubmissionCheck =
  | { status: 'off' }
  | { status: 'checked'; tracked: number; newlyChecked: number }
  | { status: 'error'; message: string };

/** Where Canvas syncing stands, shown in Settings and on the To-Do tab. */
export type CanvasSync =
  | { status: 'off' }
  | { status: 'syncing' }
  | {
      status: 'synced';
      at: Date;
      added: number;
      updated: number;
      total: number;
      submissions: SubmissionCheck;
    }
  | { status: 'error'; at: Date; message: string };

const GEMINI_API_KEY = process.env.EXPO_PUBLIC_GEMINI_API_KEY ?? '';
/** The timer's log of when it ran for a to-do keeps this many entries. */
const MAX_WORK_SESSIONS = 20;

/** Opening the app or the To-Do tab re-syncs at most this often; Sync now always does. */
const CANVAS_RESYNC_MS = 10 * 60_000;

type TodoContextValue = {
  state: TodoState;
  reload: () => void;
  addTodo: (todo: NewTodo) => Promise<void>;
  addTodos: (todos: NewTodo[]) => Promise<void>;
  setDone: (id: string, done: boolean) => Promise<void>;
  /**
   * Adds study-timer time to a to-do. `finish` also checks it off and logs the total time worked
   * as how long it took, so estimates learn from it.
   */
  addWorkedTime: (
    id: string,
    minutes: number,
    options?: { finish?: boolean; session?: { start: Date; end: Date } },
  ) => Promise<void>;
  /** Saves the study sessions in the calendar for a to-do (replacing any before). */
  setStudyBlocks: (id: string, blocks: StudySessionRecord[]) => Promise<void>;
  /** Saves where an exam is, so Day can plan the trip there. */
  setExamLocation: (id: string, location: string) => Promise<void>;
  /**
   * Logs how long a to-do really took (for an exam, how long you studied), so time estimates
   * learn from it. `finish` also checks it off, for an exam that's over.
   */
  setTimeTaken: (id: string, minutes: number, options?: { finish?: boolean }) => Promise<void>;
  removeTodo: (id: string) => Promise<void>;
  /** Saves the list without duplicate to-dos; resolves to how many were removed. */
  removeDuplicates: () => Promise<number>;
  canvasSync: CanvasSync;
  /** Pulls assignments from Canvas now, or only if it's been a while when `onlyIfStale`. */
  syncCanvas: (options?: { onlyIfStale?: boolean }) => Promise<void>;
  /** Whether a Canvas access token is saved (null while the Keychain is being read). */
  hasCanvasToken: boolean | null;
  /** Saves (or with null, removes) the access token, then syncs. */
  setCanvasToken: (token: string | null) => Promise<void>;
  /** To-dos Canvas just checked off because you turned them in, to ask how long they took. */
  justSubmitted: string[];
  /** Stops asking about one of `justSubmitted`. */
  doneAskingAbout: (id: string) => void;
};

const TodoContext = createContext<TodoContextValue | null>(null);

/** True when the last Canvas sync (a time in ms, 0 for never) is old enough to redo. */
function isStale(lastSyncedAt: number): boolean {
  return Date.now() - lastSyncedAt >= CANVAS_RESYNC_MS;
}

function newTodoId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Loads the saved to-do list once and shares it with every screen. */
export function TodoProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<TodoState>({ status: 'loading' });
  const [loadAttempt, setLoadAttempt] = useState(0);
  const planner = usePlanner();
  // Sample mode never uses the phone owner's Canvas access token.
  const isSample = useAppMode().mode === 'sample';
  const feedUrl = planner.state.status === 'ready' ? planner.state.settings.canvasFeedUrl : '';
  const [syncResult, setSyncResult] = useState<CanvasSync | null>(null);
  // The latest list, for a Canvas sync that finishes after you've checked something off.
  const latestTodos = useRef<TodoItem[] | null>(null);
  // The access token itself stays in this ref and the Keychain, never in rendered state.
  const canvasToken = useRef<string | null>(null);
  const [hasCanvasToken, setHasCanvasToken] = useState<boolean | null>(null);
  const [justSubmitted, setJustSubmitted] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    loadCanvasToken().then(
      (token) => {
        if (!cancelled) {
          canvasToken.current = token;
          setHasCanvasToken(token !== null);
        }
      },
      () => !cancelled && setHasCanvasToken(false),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadTodos().then(
      (todos) => !cancelled && setState({ status: 'ready', todos }),
      () =>
        !cancelled && setState({ status: 'error', message: "Your to-do list couldn't be loaded." }),
    );
    return () => {
      cancelled = true;
    };
  }, [loadAttempt]);

  const reload = useCallback(() => {
    setState({ status: 'loading' });
    setLoadAttempt((attempt) => attempt + 1);
  }, []);

  const todos = state.status === 'ready' ? state.todos : null;
  useEffect(() => {
    latestTodos.current = todos;
  }, [todos]);

  const save = async (next: TodoItem[]) => {
    await saveTodos(next);
    latestTodos.current = next;
    setState({ status: 'ready', todos: next });
  };

  const addTodos = async (newTodos: NewTodo[]) => {
    if (todos === null) {
      return;
    }
    const createdAt = new Date().toISOString();
    // A to-do already on the list (same title and due time) isn't added twice.
    await save(
      removeDuplicateTodos([
        ...todos,
        ...newTodos.map(({ title, dueAt, kind, location, endsAt }) => ({
          id: newTodoId(),
          title,
          dueAt: dueAt?.toISOString() ?? null,
          done: false,
          createdAt,
          ...(kind === 'exam'
            ? { kind, location: location ?? '', endsAt: endsAt?.toISOString() ?? null }
            : {}),
        })),
      ]),
    );
  };

  const addTodo = (todo: NewTodo) => addTodos([todo]);

  /** Saves a change to one to-do, starting from the latest list. */
  const updateTodo = async (id: string, change: Partial<TodoItem>) => {
    const current = latestTodos.current;
    if (current !== null) {
      await save(current.map((todo) => (todo.id === id ? { ...todo, ...change } : todo)));
    }
  };

  const setDone = (id: string, done: boolean) => updateTodo(id, { done });

  const setStudyBlocks = (id: string, blocks: StudySessionRecord[]) =>
    updateTodo(id, { studyBlocks: blocks });

  const setExamLocation = (id: string, location: string) =>
    updateTodo(id, { location: location.trim() });

  const addWorkedTime = async (
    id: string,
    minutes: number,
    { finish = false, session }: { finish?: boolean; session?: { start: Date; end: Date } } = {},
  ) => {
    const todo = latestTodos.current?.find((item) => item.id === id);
    if (todo === undefined) {
      return;
    }
    const minutesWorked = (todo.minutesWorked ?? 0) + minutes;
    const workSessions =
      session === undefined
        ? todo.workSessions
        : [
            ...(todo.workSessions ?? []),
            { start: session.start.toISOString(), end: session.end.toISOString() },
          ].slice(-MAX_WORK_SESSIONS);
    await updateTodo(id, {
      ...(minutesWorked > 0 ? { minutesWorked } : {}),
      ...(workSessions === undefined ? {} : { workSessions }),
      ...(finish
        ? { done: true, ...(minutesWorked > 0 ? { minutesTaken: minutesWorked } : {}) }
        : {}),
    });
  };

  const setTimeTaken = (id: string, minutes: number, { finish = false } = {}) =>
    updateTodo(id, finish ? { minutesTaken: minutes, done: true } : { minutesTaken: minutes });

  // Gemini guesses the kind of work and how long it takes (for an exam, how long to study) for
  // each new to-do with a due date. Until it answers (or if it can't), usual times stand in.
  const askedGemini = useRef(new Set<string>());
  const needsGuess = (todo: TodoItem) =>
    !todo.done && !todo.dismissed && todo.dueAt !== null && todo.guessMinutes === undefined;
  const unguessedIds = (todos ?? [])
    .filter(needsGuess)
    .map((todo) => todo.id)
    .join(',');
  const guessWorkload = useEffectEvent(async () => {
    const toAsk = (latestTodos.current ?? []).filter(
      (todo) => needsGuess(todo) && !askedGemini.current.has(todo.id),
    );
    if (GEMINI_API_KEY === '' || toAsk.length === 0) {
      return;
    }
    toAsk.forEach((todo) => askedGemini.current.add(todo.id));
    const guesses = new Map(
      (await guessWorkloadWithGemini(toAsk, GEMINI_API_KEY)).map((guess) => [guess.id, guess]),
    );
    const latest = latestTodos.current;
    if (latest !== null && guesses.size > 0) {
      await save(
        latest.map((todo) => {
          const guess = guesses.get(todo.id);
          return guess ? { ...todo, workKind: guess.kind, guessMinutes: guess.minutes } : todo;
        }),
      );
    }
  });
  useEffect(() => {
    if (unguessedIds === '') {
      return;
    }
    // Asked again on the next app launch if Gemini is unreachable or out of free requests.
    const timer = setTimeout(() => guessWorkload().catch(() => undefined), 0);
    return () => clearTimeout(timer);
  }, [unguessedIds]);

  const removeDuplicates = async () => {
    if (todos === null) {
      return 0;
    }
    const unique = removeDuplicateTodos(todos);
    await save(unique);
    return todos.length - unique.length;
  };

  const syncCanvas = async ({ onlyIfStale = false }: { onlyIfStale?: boolean } = {}) => {
    if (feedUrl === '' || latestTodos.current === null || syncResult?.status === 'syncing') {
      return;
    }
    const lastAt = syncResult !== null && 'at' in syncResult ? syncResult.at.getTime() : 0;
    if (onlyIfStale && !isStale(lastAt)) {
      return;
    }
    setSyncResult({ status: 'syncing' });
    try {
      const items = await fetchCanvasFeed(feedUrl, new Date());
      const current = latestTodos.current ?? [];
      const merged = mergeCanvasItems(current, items, newTodoId, new Date().toISOString());
      await save(merged.todos);
      const submissions = await checkSubmissions(merged.todos);
      setSyncResult({
        status: 'synced',
        at: new Date(),
        added: merged.added,
        updated: merged.updated,
        total: items.length - merged.skipped,
        submissions,
      });
    } catch (error) {
      setSyncResult({
        status: 'error',
        at: new Date(),
        message: error instanceof Error ? error.message : "Couldn't sync with Canvas.",
      });
    }
  };

  /**
   * With an access token, asks Canvas what you've turned in, tags each to-do, and checks off
   * submitted work. A failure here doesn't undo the feed sync; it's reported on its own.
   */
  const checkSubmissions = async (list: TodoItem[]): Promise<SubmissionCheck> => {
    const token = isSample ? null : canvasToken.current;
    const origin = canvasOrigin(feedUrl);
    if (token === null || origin === null) {
      return { status: 'off' };
    }
    try {
      const statuses = await fetchSubmissionStatuses(origin, token, new Date());
      const result = applySubmissionStatuses(latestTodos.current ?? list, statuses);
      await save(result.todos);
      if (result.newlyChecked.length > 0) {
        const ids = result.newlyChecked
          .filter((todo) => todo.minutesTaken === undefined)
          .map((todo) => todo.id);
        setJustSubmitted((previous) => [...previous, ...ids]);
      }
      return {
        status: 'checked',
        tracked: statuses.length,
        newlyChecked: result.newlyChecked.length,
      };
    } catch (error) {
      return {
        status: 'error',
        message: error instanceof Error ? error.message : "Couldn't check your submissions.",
      };
    }
  };

  const setCanvasToken = async (token: string | null) => {
    if (token === null) {
      await removeCanvasToken();
    } else {
      await saveCanvasToken(token);
    }
    canvasToken.current = token?.trim() ?? null;
    setHasCanvasToken(token !== null);
    await syncCanvas();
  };

  const doneAskingAbout = (id: string) =>
    setJustSubmitted((previous) => previous.filter((other) => other !== id));

  // Sync when the list is loaded and whenever the feed link changes (added or replaced).
  const autoSync = useEffectEvent(() => {
    syncCanvas({ onlyIfStale: true }).catch(() => undefined);
  });
  const listLoaded = todos !== null;
  useEffect(() => {
    if (!listLoaded || feedUrl === '') {
      return;
    }
    // Start just after this render, so the saved list shows first and then updates.
    const timer = setTimeout(autoSync, 0);
    return () => clearTimeout(timer);
  }, [listLoaded, feedUrl]);

  const canvasSync: CanvasSync =
    feedUrl === '' ? { status: 'off' } : (syncResult ?? { status: 'syncing' });

  const removeTodo = async (id: string) => {
    if (todos !== null) {
      // A Canvas item would come back on the next sync, so it's hidden instead of deleted.
      await save(
        todos.flatMap((todo) => {
          if (todo.id !== id) {
            return [todo];
          }
          return todo.canvasId === undefined ? [] : [{ ...todo, dismissed: true }];
        }),
      );
    }
  };

  return (
    <TodoContext.Provider
      value={{
        state,
        reload,
        addTodo,
        addTodos,
        setDone,
        setStudyBlocks,
        setExamLocation,
        setTimeTaken,
        addWorkedTime,
        removeTodo,
        removeDuplicates,
        canvasSync,
        syncCanvas,
        hasCanvasToken,
        setCanvasToken,
        justSubmitted,
        doneAskingAbout,
      }}>
      {children}
    </TodoContext.Provider>
  );
}

export function useTodos(): TodoContextValue {
  const value = useContext(TodoContext);
  if (value === null) {
    throw new Error('useTodos must be used inside TodoProvider.');
  }
  return value;
}
