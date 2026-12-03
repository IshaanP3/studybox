import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';

import { studySessionTitle, usePhoneEvents } from '@/hooks/use-study-sessions';
import type { StudyBlock } from '@/lib/homework-plan';
import { planSessionMoves, type SessionMove } from '@/lib/missed-sessions';
import {
  addEventToPhoneCalendar,
  deleteCalendarEvent,
  findCalendarEvent,
  moveCalendarEvent,
} from '@/lib/phone-calendar';
import { tripMeetings } from '@/lib/places';
import type { StudySessionRecord, TodoItem } from '@/lib/todos';
import { useAppMode } from '@/state/app-mode-context';
import { usePlanner } from '@/state/planner-context';
import { useTodos } from '@/state/todo-context';

/** While the app is open, missed sessions are looked for this often. */
const CHECK_EVERY_MS = 5 * 60_000;

/** A session that was moved (or removed, when `to` is null), for the note and Undo. */
export type MovedSession = {
  todoId: string;
  title: string;
  from: StudyBlock;
  to: StudyBlock | null;
};

type SessionMoverValue = {
  /** What was moved last time, until you dismiss or undo it. */
  moved: MovedSession[];
  /** Puts the last moves back, and keeps those sessions where they were. */
  undo: () => Promise<void>;
  dismiss: () => void;
};

const SessionMoverContext = createContext<SessionMoverValue | null>(null);

function isoBlock(block: StudyBlock): { start: string; end: string } {
  return { start: block.start.toISOString(), end: block.end.toISOString() };
}

function sameStart(record: StudySessionRecord, block: StudyBlock): boolean {
  return new Date(record.start).getTime() === block.start.getTime();
}

/**
 * Moves study sessions you missed (their time passed, the timer never ran, and the work isn't
 * done) to the next free gap, in the iPhone calendar too, or removes them when nothing fits
 * before the deadline. Runs when the app opens or comes back, and every few minutes.
 */
export function SessionMoverProvider({ children }: { children: ReactNode }) {
  const { state, setStudyBlocks } = useTodos();
  const planner = usePlanner();
  const calendar = usePhoneEvents();
  // Sample mode never touches the phone's calendar; it only moves the sample sessions.
  const isSample = useAppMode().mode === 'sample';
  const [moved, setMoved] = useState<MovedSession[]>([]);
  const before = useRef(new Map<string, StudySessionRecord[]>());
  const running = useRef(false);
  const todos = state.status === 'ready' ? state.todos : null;

  /** The calendar event for a session: its saved ID, or a match by title and time. */
  const eventIdFor = async (todo: TodoItem, index: number, count: number, from: StudyBlock) => {
    const saved = todo.studyBlocks?.[index]?.eventId;
    if (isSample || saved !== undefined) {
      return saved;
    }
    const found = await findCalendarEvent(
      studySessionTitle(todo, index, count),
      from.start,
      from.end,
    );
    return found ?? undefined;
  };

  const applyMoves = async (moves: SessionMove[]) => {
    const snapshot = new Map<string, StudySessionRecord[]>();
    const applied: MovedSession[] = [];
    for (const todoId of new Set(moves.map((move) => move.todo.id))) {
      const todoMoves = moves.filter((move) => move.todo.id === todoId);
      const { todo } = todoMoves[0];
      const records = todo.studyBlocks ?? [];
      snapshot.set(todoId, records);
      const next: (StudySessionRecord | null)[] = [...records];
      for (const move of todoMoves) {
        const eventId = await eventIdFor(todo, move.index, records.length, move.from);
        if (move.to === null) {
          if (eventId !== undefined) {
            await deleteCalendarEvent(eventId);
          }
          next[move.index] = null;
        } else {
          let newId = eventId;
          if (!isSample && eventId !== undefined) {
            await moveCalendarEvent(eventId, move.to.start, move.to.end);
          } else if (!isSample) {
            // The old event is gone (deleted by hand); put the session back in the calendar.
            newId = (
              await addEventToPhoneCalendar({
                title: studySessionTitle(todo, move.index, records.length),
                start: move.to.start,
                end: move.to.end,
                location: '',
              })
            ).eventId;
          }
          next[move.index] = { ...isoBlock(move.to), ...(newId ? { eventId: newId } : {}) };
        }
        applied.push({ todoId, title: todo.title, from: move.from, to: move.to });
      }
      await setStudyBlocks(
        todoId,
        next.filter((record): record is StudySessionRecord => record !== null),
      );
    }
    before.current = snapshot;
    setMoved(applied);
  };

  const check = useEffectEvent(async () => {
    const ready = calendar.status === 'ready';
    if (running.current || todos === null || planner.state.status !== 'ready' || !ready) {
      return;
    }
    const moves = planSessionMoves({
      todos,
      classes: tripMeetings(planner.state.classes, planner.state.places),
      calendarBusy: calendar.data,
      now: new Date(),
      semester: planner.state.semester,
    });
    if (moves.length === 0) {
      return;
    }
    running.current = true;
    try {
      await applyMoves(moves);
    } finally {
      running.current = false;
    }
  });

  const undo = async () => {
    const current = todos ?? [];
    for (const [todoId, records] of before.current) {
      const todo = current.find((item) => item.id === todoId);
      if (todo === undefined) {
        continue;
      }
      const restored: StudySessionRecord[] = [];
      for (const [index, record] of records.entries()) {
        const move = moved.find((item) => item.todoId === todoId && sameStart(record, item.from));
        if (move === undefined) {
          restored.push(record);
          continue;
        }
        let eventId = record.eventId;
        if (!isSample && move.to !== null) {
          const { to } = move;
          eventId = todo.studyBlocks?.find((item) => sameStart(item, to))?.eventId ?? eventId;
          if (eventId !== undefined) {
            await moveCalendarEvent(eventId, move.from.start, move.from.end);
          }
        } else if (!isSample) {
          eventId = (
            await addEventToPhoneCalendar({
              title: studySessionTitle(todo, index, records.length),
              start: move.from.start,
              end: move.from.end,
              location: '',
            })
          ).eventId;
        }
        restored.push({ ...record, ...(eventId ? { eventId } : {}), stayPut: true });
      }
      await setStudyBlocks(todoId, restored);
    }
    before.current = new Map();
    setMoved([]);
  };

  // Look again whenever sessions, the timer's log, or the calendar change.
  const watchKey =
    todos === null
      ? null
      : JSON.stringify([
          todos.map((todo) => [todo.id, todo.done, todo.studyBlocks, todo.workSessions]),
          calendar.status,
        ]);
  useEffect(() => {
    if (watchKey === null) {
      return;
    }
    const run = () => {
      check().catch(() => undefined); // Calendar trouble: try again on the next check.
    };
    const first = setTimeout(run, 0);
    const timer = setInterval(run, CHECK_EVERY_MS);
    const subscription = AppState.addEventListener('change', (appState) => {
      if (appState === 'active') {
        run();
      }
    });
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      subscription.remove();
    };
  }, [watchKey]);

  return (
    <SessionMoverContext.Provider value={{ moved, undo, dismiss: () => setMoved([]) }}>
      {children}
    </SessionMoverContext.Provider>
  );
}

export function useSessionMover(): SessionMoverValue {
  const value = useContext(SessionMoverContext);
  if (value === null) {
    throw new Error('useSessionMover must be used inside SessionMoverProvider.');
  }
  return value;
}
