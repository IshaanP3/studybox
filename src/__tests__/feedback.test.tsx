import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { FeedbackForm, FeedbackSettings } from '@/components/feedback';
import {
  type FeedbackEntry,
  feedbackAsText,
  feedbackProblem,
  isFeedbackEntry,
  screenForPath,
} from '@/lib/feedback';
import { loadFeedback, saveFeedback, setSampleStorage } from '@/lib/storage';
import { FeedbackProvider } from '@/state/feedback-context';

const entry = (id: string, at: string, extra: Partial<FeedbackEntry> = {}): FeedbackEntry => ({
  id,
  at,
  name: '',
  screen: 'Day',
  liked: '',
  confusing: '',
  rating: null,
  ...extra,
});

describe('feedback helpers', () => {
  it('prefills the screen from the tab', () => {
    expect(
      ['/', '/todo', '/map', '/classes', '/dorm', '/settings', '/odd'].map(screenForPath),
    ).toEqual(['Day', 'To-Do', 'Map', 'Classes', 'Dorm', 'Settings', 'Other']);
  });

  it('needs something said or a rating', () => {
    const blank = { name: '', screen: 'Day' as const, liked: ' ', confusing: '', rating: null };
    expect(feedbackProblem(blank)).toMatch(/Write what you liked/);
    expect(feedbackProblem({ ...blank, rating: 4 })).toBeNull();
    expect(feedbackProblem({ ...blank, confusing: 'Plan card' })).toBeNull();
    expect(feedbackProblem({ ...blank, rating: 7 })).toMatch(/1 to 5/);
  });

  it('copies everything as text, newest first', () => {
    const text = feedbackAsText([
      entry('a', new Date(2026, 9, 26, 9).toISOString(), { liked: 'Timeline', rating: 5 }),
      entry('b', new Date(2026, 9, 26, 15).toISOString(), {
        name: 'Alex',
        screen: 'To-Do',
        confusing: 'The Plan card',
      }),
    ]);
    expect(text).toBe(
      'Mon, Oct 26 3:00 PM · To-Do · Alex\nConfusing: The Plan card\n\nMon, Oct 26 9:00 AM · Day · 5/5\nLiked: Timeline',
    );
  });

  it('rejects saved entries in the wrong shape', () => {
    expect(isFeedbackEntry(entry('a', 'now'))).toBe(true);
    expect(isFeedbackEntry({ ...entry('a', 'now'), screen: 'Kitchen' })).toBe(false);
  });
});

describe('feedback from a classmate', () => {
  beforeEach(async () => {
    setSampleStorage(false);
    await AsyncStorage.clear();
  });

  it('is written in the form and shows up in Settings', async () => {
    await render(
      <FeedbackProvider>
        <FeedbackSettings />
        <FeedbackForm />
      </FeedbackProvider>,
    );
    await fireEvent.press(screen.getByText('Send feedback'));
    await fireEvent.changeText(await screen.findByLabelText('Your name'), 'Alex');
    await fireEvent.changeText(screen.getByLabelText('What was confusing'), 'The Plan card');
    await fireEvent.press(screen.getByText('4★'));
    // The last "Send feedback" is the form's button (the others are the Settings row and title).
    const sendButtons = screen.getAllByText('Send feedback');
    await fireEvent.press(sendButtons[sendButtons.length - 1]);
    expect(await screen.findByText('Thanks!')).toBeTruthy();
    await fireEvent.press(screen.getAllByText('Done')[0]);
    expect(await screen.findByText('Confusing: The Plan card')).toBeTruthy();
    expect(screen.getByText('Settings · Alex · 4★')).toBeTruthy();
  });

  it('is kept while sample data is showing', async () => {
    setSampleStorage(true);
    await saveFeedback([entry('a', new Date().toISOString(), { liked: 'Sample week' })]);
    setSampleStorage(false);
    expect((await loadFeedback()).map((saved) => saved.liked)).toEqual(['Sample week']);
  });
});
