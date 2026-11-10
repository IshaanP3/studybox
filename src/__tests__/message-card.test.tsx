import { fireEvent, render, screen } from '@testing-library/react-native';

import { MessageCard } from '@/components/status-card';

describe('MessageCard', () => {
  it('opens with one line and shows the details on tap, then hides them again', async () => {
    await render(
      <MessageCard
        icon="cloud.snow"
        title="Snow (80%) at 9 AM"
        message="Leave 8 min earlier, or take the 22 Illini at 9:12 AM."
        details="Walking takes about 8 min longer in snow."
      />,
    );
    expect(screen.queryByText('Walking takes about 8 min longer in snow.')).toBeNull();
    await fireEvent.press(screen.getByText('Snow (80%) at 9 AM'));
    expect(screen.getByText('Walking takes about 8 min longer in snow.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Snow (80%) at 9 AM'));
    expect(screen.queryByText('Walking takes about 8 min longer in snow.')).toBeNull();
  });

  it('runs its action without opening the details', async () => {
    const onAction = jest.fn();
    await render(
      <MessageCard
        title="Snow at 9 AM"
        message="Leave 8 min earlier."
        details="The full explanation."
        actionLabel="Switch to Bus"
        onAction={onAction}
      />,
    );
    await fireEvent.press(screen.getByText('Switch to Bus'));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('The full explanation.')).toBeNull();
  });

  it('has nothing to open without details', async () => {
    await render(
      <MessageCard title="All caught up" message="Tap + when something new comes up." />,
    );
    await fireEvent.press(screen.getByText('All caught up'));
    expect(screen.getByText('Tap + when something new comes up.')).toBeTruthy();
  });
});
