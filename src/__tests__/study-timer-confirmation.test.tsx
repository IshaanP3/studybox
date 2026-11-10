/**
 * The study timer from start to stop: what the confirmation says, and that the session is still
 * there, saved once, after the app restarts.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Fragment } from 'react';
import { Alert, type AlertButton, Pressable } from 'react-native';

import { StartTimerButton, TimerBar } from '@/components/study-timer';
import { loadTimer, loadTodos, saveTodos, setSampleStorage } from '@/lib/storage';
import type { TodoItem } from '@/lib/todos';
import { useTodos } from '@/state/todo-context';
import { renderWithStores } from '@/test-utils/render-with-stores';

const START = new Date(2026, 10, 2, 14, 0);
const MS_PER_MINUTE = 60_000;

const mp3: TodoItem = {
  id: 'mp3',
  title: 'MP3',
  course: 'CS 124',
  dueAt: null,
  done: false,
  createdAt: START.toISOString(),
};

/** The bar, and start and remove buttons for each to-do, inside the same stores as the app. */
function TimerControls() {
  const { state, removeTodo } = useTodos();
  if (state.status !== 'ready') {
    return null;
  }
  return (
    <>
      <TimerBar />
      {state.todos.map((todo) => (
        <Fragment key={todo.id}>
          <StartTimerButton todo={todo} plannedMinutes={null} />
          <Pressable
            accessibilityLabel={`Remove ${todo.title}`}
            onPress={() => removeTodo(todo.id)}
          />
        </Fragment>
      ))}
    </>
  );
}

const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);

/** Taps a button on the alert showing now. */
async function chooseInAlert(text: string) {
  const buttons: AlertButton[] = alert.mock.calls.at(-1)?.[2] ?? [];
  await act(async () => {
    buttons.find((button) => button.text === text)?.onPress?.();
  });
}

/** Starts timing `title`, lets `minutes` pass, stops, and answers the "Finished?" question. */
async function timeSession(title: string, minutes: number, answer: 'Not yet' | 'Finished') {
  await fireEvent.press(await screen.findByLabelText(`Start the timer for ${title}`));
  await screen.findByLabelText(`Stop the timer for ${title}`);
  jest.setSystemTime(START.getTime() + minutes * MS_PER_MINUTE);
  await fireEvent.press(screen.getByLabelText(`Stop the timer for ${title}`));
  await chooseInAlert(answer);
}

beforeEach(async () => {
  // Only the clock is faked, so the stores' timers and promises run as usual.
  jest.useFakeTimers({
    now: START,
    doNotFake: [
      'cancelAnimationFrame',
      'cancelIdleCallback',
      'clearImmediate',
      'clearInterval',
      'clearTimeout',
      'hrtime',
      'nextTick',
      'performance',
      'queueMicrotask',
      'requestAnimationFrame',
      'requestIdleCallback',
      'setImmediate',
      'setInterval',
      'setTimeout',
    ],
  });
  alert.mockClear();
  setSampleStorage(false);
  await AsyncStorage.clear();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('stopping the study timer', () => {
  it('confirms the course and minutes, and the session is saved once after a restart', async () => {
    await saveTodos([mp3]);
    const app = await renderWithStores(<TimerControls />);
    await timeSession('MP3', 25, 'Not yet');
    await waitFor(() =>
      expect(alert).toHaveBeenLastCalledWith('Saved', '25 min saved on MP3 for CS 124.'),
    );

    await app.unmount();
    await renderWithStores(<TimerControls />);
    await screen.findByLabelText('Start the timer for MP3');

    expect(screen.queryByLabelText('Stop the timer for MP3')).toBeNull();
    expect(await loadTimer()).toBeNull();
    const [saved] = await loadTodos();
    expect(saved.minutesWorked).toBe(25);
    expect(saved.workSessions).toHaveLength(1);
  });

  it('shows this session and the total when there was earlier time', async () => {
    await saveTodos([{ ...mp3, minutesWorked: 40 }]);
    await renderWithStores(<TimerControls />);
    await timeSession('MP3', 25, 'Finished');
    await waitFor(() =>
      expect(alert).toHaveBeenLastCalledWith(
        'Saved',
        '25 min saved on MP3 for CS 124 (1 h 5 min in all).',
      ),
    );
  });

  it('leaves the course out for a to-do without one', async () => {
    await saveTodos([{ ...mp3, title: 'Read chapter 3', course: undefined }]);
    await renderWithStores(<TimerControls />);
    await timeSession('Read chapter 3', 10, 'Not yet');
    await waitFor(() =>
      expect(alert).toHaveBeenLastCalledWith('Saved', '10 min saved on Read chapter 3.'),
    );
  });

  it('says no minutes were added for under a minute', async () => {
    await saveTodos([mp3]);
    await renderWithStores(<TimerControls />);
    await timeSession('MP3', 0.2, 'Not yet');
    await waitFor(() =>
      expect(alert).toHaveBeenLastCalledWith(
        'No time added',
        'Under a minute, so no minutes were added to MP3 for CS 124.',
      ),
    );
  });

  it('does not claim to save time for a to-do removed while timing', async () => {
    await saveTodos([mp3]);
    await renderWithStores(<TimerControls />);
    await fireEvent.press(await screen.findByLabelText('Start the timer for MP3'));
    await screen.findByLabelText('Stop the timer for MP3');
    await fireEvent.press(screen.getByLabelText('Remove MP3'));
    jest.setSystemTime(START.getTime() + 25 * MS_PER_MINUTE);
    await fireEvent.press(screen.getByLabelText('Stop the timer for MP3'));
    await chooseInAlert('Not yet');
    await waitFor(() =>
      expect(alert).toHaveBeenLastCalledWith(
        'Time not saved',
        'MP3 isn’t on your to-do list anymore.',
      ),
    );
  });
});
