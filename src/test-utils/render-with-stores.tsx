/** Test helper: renders a screen inside the same stores the app's layout wraps every tab in. */
import { render } from '@testing-library/react-native';
import type { ReactElement, ReactNode } from 'react';

import { AppModeProvider, useAppMode } from '@/state/app-mode-context';
import { FavoritesProvider } from '@/state/favorites-context';
import { FeedbackProvider } from '@/state/feedback-context';
import { FollowTripProvider } from '@/state/follow-trip-context';
import { MorningProvider } from '@/state/morning-context';
import { PlannerProvider } from '@/state/planner-context';
import { SessionMoverProvider } from '@/state/session-mover';
import { TimerProvider } from '@/state/timer-context';
import { TodoProvider } from '@/state/todo-context';

/** Like the app's layout: the stores load once it's known whether this is sample mode. */
function Stores({ children }: { children: ReactNode }) {
  const { mode } = useAppMode();
  if (mode === 'loading') {
    return null;
  }
  return (
    <PlannerProvider key={mode}>
      <TodoProvider>
        <TimerProvider>
          <MorningProvider>
            <SessionMoverProvider>
              <FollowTripProvider>
                <FavoritesProvider>{children}</FavoritesProvider>
              </FollowTripProvider>
            </SessionMoverProvider>
          </MorningProvider>
        </TimerProvider>
      </TodoProvider>
    </PlannerProvider>
  );
}

/** Renders a screen inside the same stores the app wraps every tab in. */
export async function renderWithStores(ui: ReactElement) {
  return await render(
    <AppModeProvider>
      <FeedbackProvider>
        <Stores>{ui}</Stores>
      </FeedbackProvider>
    </AppModeProvider>,
  );
}
