import * as Haptics from 'expo-haptics';
import { useState } from 'react';

import { type LiveQuery, useLiveQuery } from '@/hooks/use-live-query';
import { PLAN_DAYS, type StudyBlock } from '@/lib/homework-plan';
import { addEventToPhoneCalendar, type PhoneEvent, phoneEvents } from '@/lib/phone-calendar';
import { addDays, startOfDay } from '@/lib/schedule';
import type { StudySessionRecord, TodoItem } from '@/lib/todos';
import { useAppMode } from '@/state/app-mode-context';
import { useTodos } from '@/state/todo-context';

/** Calendar events change rarely; re-read them every few minutes while a screen shows them. */
const CALENDAR_REFRESH_MS = 5 * 60_000;
const NO_EVENTS: LiveQuery<PhoneEvent[]> = { status: 'ready', data: [] };

/**
 * The phone's calendar events for the week the planner looks at. Sample mode never reads the
 * phone's calendar, so it gets none.
 */
export function usePhoneEvents(): LiveQuery<PhoneEvent[]> {
  const isSample = useAppMode().mode === 'sample';
  const events = useLiveQuery(
    isSample ? null : `phone-events-${startOfDay(new Date()).getTime()}`,
    () => {
      const from = new Date();
      return phoneEvents(from, addDays(from, PLAN_DAYS + 1));
    },
    CALENDAR_REFRESH_MS,
  );
  return isSample ? NO_EVENTS : events;
}

/** "Work on MP4 (CS 124), part 1 of 2": the calendar title of one study session. */
export function studySessionTitle(todo: TodoItem, index: number, count: number): string {
  const verb = todo.kind === 'exam' ? 'Study for' : 'Work on';
  const title = `${verb} ${todo.title}${todo.course ? ` (${todo.course})` : ''}`;
  return count === 1 ? title : `${title}, part ${index + 1} of ${count}`;
}

/**
 * Adding a to-do's study sessions to the iPhone calendar, shared by the Plan card and the Day
 * timeline. In sample mode the sessions are only remembered in the sample week.
 */
export function useAddStudySessions() {
  const { setStudyBlocks } = useTodos();
  const isSample = useAppMode().mode === 'sample';
  const [addingId, setAddingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);

  const add = async (todo: TodoItem, sessions: StudyBlock[]) => {
    setAddingId(todo.id);
    setMessage(null);
    try {
      let calendarName = isSample ? 'this sample week only (not your real Calendar)' : '';
      const records: StudySessionRecord[] = [];
      for (const [index, session] of sessions.entries()) {
        const record: StudySessionRecord = {
          start: session.start.toISOString(),
          end: session.end.toISOString(),
        };
        if (!isSample) {
          const added = await addEventToPhoneCalendar({
            title: studySessionTitle(todo, index, sessions.length),
            start: session.start,
            end: session.end,
            location: '',
          });
          calendarName = added.calendarTitle;
          record.eventId = added.eventId;
        }
        records.push(record);
      }
      await setStudyBlocks(todo.id, records);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      setMessage({
        text:
          sessions.length === 1
            ? `Added ${todo.title} to ${calendarName}.`
            : `Added ${sessions.length} sessions for ${todo.title} to ${calendarName}.`,
        isError: false,
      });
    } catch (error) {
      setMessage({
        text:
          error instanceof Error ? error.message : "Couldn't add it to your calendar. Try again.",
        isError: true,
      });
    } finally {
      setAddingId(null);
    }
  };

  return { add, addingId, message };
}
