import { useEffect, useEffectEvent, useRef } from 'react';
import { Alert, AppState } from 'react-native';

import { planFirstTrip } from '@/hooks/use-leave-reminders';
import { weatherPlace } from '@/hooks/use-weather';
import {
  type MorningLog,
  morningQuestion,
  morningsToGo,
  prepMinutesOf,
  prepTimeToUse,
} from '@/lib/prep-time';
import { atMinutes, classDayOn } from '@/lib/schedule';
import { cachedForecast } from '@/lib/weather';
import { examEvents } from '@/lib/todos';
import { useMornings } from '@/state/morning-context';
import { usePlanner } from '@/state/planner-context';
import { useTodos } from '@/state/todo-context';

/** What to say after "Leaving now", so you can see the app learning. */
function describeLogged(logs: MorningLog[], typedMinutes: number): string {
  const today = logs[logs.length - 1];
  const minutes = today === undefined ? null : prepMinutesOf(today);
  if (minutes === null) {
    return "That morning looked off (under 5 minutes or over 4 hours), so it won't count.";
  }
  const toGo = morningsToGo(logs);
  if (toGo > 0) {
    return `You took ${minutes} min to get ready. ${toGo} more ${toGo === 1 ? 'morning' : 'mornings'} and the app starts using your real time instead of ${typedMinutes} min.`;
  }
  const { minutes: using, learnedFrom } = prepTimeToUse(typedMinutes, logs);
  return `You took ${minutes} min to get ready. Your wake-up times now use ${using} min, your typical time over the last ${learnedFrom} mornings.`;
}

/**
 * The popup that teaches the app your real prep time. On a class morning it asks "Just woke
 * up?" as the app opens, then "Heading out?" the next time it opens. It draws nothing itself.
 */
export function MorningCheckIn() {
  const { state } = usePlanner();
  const { state: todoState } = useTodos();
  const { logs, record, savePlannedLeave } = useMornings();
  // "Not yet" stays quiet until the app has been left and opened again.
  const waitingForNextOpen = useRef(false);
  const showing = useRef(false);

  const ask = useEffectEvent(() => {
    if (
      state.status !== 'ready' ||
      logs === null ||
      showing.current ||
      waitingForNextOpen.current
    ) {
      return;
    }
    const now = new Date();
    const exams = todoState.status === 'ready' ? examEvents(todoState.todos) : [];
    // Classes and exams only: saved-place routines like the gym don't count as a class morning,
    // so breaks and gym-only days don't ask, and the learned prep time comes from class mornings.
    const schedule = state.classes;
    const [firstClass] = classDayOn(now, schedule, exams, state.semester).classes;
    const question = morningQuestion({
      logs,
      firstClassStartsAt: firstClass === undefined ? null : atMinutes(now, firstClass.startMinutes),
      now,
    });
    if (question === null) {
      return;
    }
    const typed = state.settings.prepMinutes;
    const notYet = () => {
      showing.current = false;
      waitingForNextOpen.current = true;
    };
    const answer = (choice: 'wake' | 'leave' | 'skip') => {
      showing.current = false;
      record(choice).then(
        (updated) => {
          if (choice === 'leave') {
            Alert.alert('Logged', describeLogged(updated, typed));
          }
          if (choice === 'wake') {
            notePlan(updated).catch(() => undefined); // Without it, only lateness is skipped.
          }
        },
        () => Alert.alert("Couldn't save that", 'Try again next time you open the app.'),
      );
    };
    // Saves when today's plan says to leave, so Insights can show how early or late you leave.
    const notePlan = async (updated: MorningLog[]) => {
      const settings = state.settings;
      const trip = await planFirstTrip({
        classes: schedule,
        exams,
        settings,
        prepMinutes: prepTimeToUse(typed, updated).minutes,
        day: now,
        now: new Date(),
        forecast: await cachedForecast(weatherPlace(settings)).catch(() => null),
        semester: state.semester,
      });
      if (trip?.leaveAt) {
        await savePlannedLeave(trip.leaveAt);
      }
    };
    const skip = {
      text: 'Skip today',
      style: 'destructive' as const,
      onPress: () => answer('skip'),
    };
    showing.current = true;
    // The main answer first, so it's the top button when iOS stacks them; "Not yet" goes last.
    const main =
      question === 'wake'
        ? { title: 'Just woke up?', text: 'I’m up', onPress: () => answer('wake') }
        : { title: 'Heading out?', text: 'Leaving now', onPress: () => answer('leave') };
    Alert.alert(
      main.title,
      undefined,
      [
        { text: main.text, onPress: main.onPress },
        skip,
        { text: 'Not yet', style: 'cancel', onPress: notYet },
      ],
      { cancelable: true, onDismiss: notYet },
    );
  });

  const ready = state.status === 'ready' && logs !== null;
  useEffect(() => {
    if (!ready) {
      return;
    }
    // Ask once everything has loaded, and again each time the app comes back to the front.
    // Only leaving the app counts as a new open, not pulling down Control Center.
    const first = setTimeout(ask, 0);
    const subscription = AppState.addEventListener('change', (appState) => {
      if (appState === 'background') {
        waitingForNextOpen.current = false;
      }
      if (appState === 'active') {
        ask();
      }
    });
    return () => {
      clearTimeout(first);
      subscription.remove();
    };
  }, [ready]);

  return null;
}
