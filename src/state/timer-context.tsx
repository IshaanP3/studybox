import * as Haptics from 'expo-haptics';
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';
import { Alert } from 'react-native';

import { formatDuration } from '@/lib/format';
import { cancelTimerNudge, scheduleTimerNudge } from '@/lib/notifications';
import { loadTimer, saveTimer } from '@/lib/storage';
import { type ActiveTimer, elapsedMinutes } from '@/lib/study-timer';
import type { TodoItem } from '@/lib/todos';
import { useAppMode } from '@/state/app-mode-context';
import { useTodos } from '@/state/todo-context';

const MS_PER_MINUTE = 60_000;

/** When a timer ran, from its start until now. */
function sessionOf(timer: ActiveTimer): { start: Date; end: Date } {
  return { start: new Date(timer.startedAt), end: new Date() };
}

type TimerContextValue = {
  /** The running timer, or null. */
  active: ActiveTimer | null;
  /** Starts timing a to-do; asks first if another one is being timed. */
  start: (todo: TodoItem, plannedMinutes: number | null) => void;
  /** Stops the timer and asks whether the work is finished. */
  stop: () => void;
};

const TimerContext = createContext<TimerContextValue | null>(null);

/** The study timer: one at a time, saved so it keeps counting while the app is closed. */
export function TimerProvider({ children }: { children: ReactNode }) {
  const { state, addWorkedTime } = useTodos();
  const isSample = useAppMode().mode === 'sample';
  const [active, setActive] = useState<ActiveTimer | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadTimer().then(
      (timer) => !cancelled && setActive(timer),
      () => undefined, // No saved timer to pick back up; start fresh.
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const todoFor = (id: string) =>
    state.status === 'ready' ? state.todos.find((todo) => todo.id === id) : undefined;

  const clear = async () => {
    setActive(null);
    await saveTimer(null);
    await cancelTimerNudge().catch(() => undefined);
  };

  const begin = async (todo: TodoItem, plannedMinutes: number | null) => {
    const timer: ActiveTimer = {
      todoId: todo.id,
      title: todo.title,
      startedAt: new Date().toISOString(),
      plannedMinutes,
    };
    setActive(timer);
    await saveTimer(timer);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    // Sample mode never sends notifications to whoever's phone it is.
    if (plannedMinutes !== null && !isSample) {
      await scheduleTimerNudge(
        todo.title,
        new Date(Date.now() + plannedMinutes * MS_PER_MINUTE),
      ).catch(() => undefined);
    }
  };

  const start = (todo: TodoItem, plannedMinutes: number | null) => {
    if (active?.todoId === todo.id) {
      return;
    }
    const failed = () => Alert.alert("Couldn't start the timer", 'Try again.');
    if (active === null) {
      begin(todo, plannedMinutes).catch(failed);
      return;
    }
    const minutes = elapsedMinutes(active, new Date());
    Alert.alert(
      `Switch to ${todo.title}?`,
      `The ${formatDuration(Math.max(1, minutes))} on ${active.title} will be saved.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Switch',
          onPress: () =>
            addWorkedTime(active.todoId, minutes, { session: sessionOf(active) })
              .then(() => begin(todo, plannedMinutes))
              .catch(failed),
        },
      ],
    );
  };

  const stop = () => {
    if (active === null) {
      return;
    }
    const minutes = elapsedMinutes(active, new Date());
    const todo = todoFor(active.todoId);
    const before = todo?.minutesWorked ?? 0;
    const thisTime =
      minutes < 1 ? 'Under a minute this time.' : `You worked ${formatDuration(minutes)} this time`;
    const inAll =
      minutes >= 1 && before > 0 ? ` (${formatDuration(before + minutes)} in all).` : '.';
    const worked = todo?.course ? `${active.title} for ${todo.course}` : active.title;
    const confirmSaved = () => {
      if (todo === undefined) {
        Alert.alert('Time not saved', `${active.title} isn’t on your to-do list anymore.`);
      } else if (minutes < 1) {
        Alert.alert('No time added', `Under a minute, so no minutes were added to ${worked}.`);
      } else {
        Alert.alert('Saved', `${formatDuration(minutes)} saved on ${worked}${inAll}`);
      }
    };
    const save = (finish: boolean) =>
      addWorkedTime(active.todoId, minutes, { finish, session: sessionOf(active) })
        .then(clear)
        .then(confirmSaved)
        .catch(() => Alert.alert("Couldn't save the time", 'Try again.'));
    Alert.alert(`Finished ${active.title}?`, minutes < 1 ? thisTime : thisTime + inAll, [
      {
        text: 'Don’t count it',
        style: 'destructive',
        onPress: () => clear().catch(() => undefined),
      },
      { text: 'Not yet', onPress: () => save(false) },
      { text: 'Finished', style: 'cancel', onPress: () => save(true) },
    ]);
  };

  return <TimerContext.Provider value={{ active, start, stop }}>{children}</TimerContext.Provider>;
}

export function useStudyTimer(): TimerContextValue {
  const value = useContext(TimerContext);
  if (value === null) {
    throw new Error('useStudyTimer must be used inside TimerProvider.');
  }
  return value;
}
