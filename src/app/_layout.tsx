import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import { useColorScheme } from 'react-native';

import AppTabs from '@/components/app-tabs';
import { FeedbackButton, FeedbackForm } from '@/components/feedback';
import { LeaveReminderScheduler } from '@/components/leave-reminder-scheduler';
import { MorningCheckIn } from '@/components/morning-check-in';
import { WelcomeGate } from '@/components/welcome-gate';
import { AppModeProvider, useAppMode } from '@/state/app-mode-context';
import { FavoritesProvider } from '@/state/favorites-context';
import { FeedbackProvider } from '@/state/feedback-context';
import { FollowTripProvider } from '@/state/follow-trip-context';
import { MorningProvider } from '@/state/morning-context';
import { PlannerProvider } from '@/state/planner-context';
import { SessionMoverProvider } from '@/state/session-mover';
import { TimerProvider } from '@/state/timer-context';
import { TodoProvider } from '@/state/todo-context';

export default function RootLayout() {
  const colorScheme = useColorScheme();
  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <AppModeProvider>
        {/* Outside the per-mode stores, so feedback left in sample mode is kept. */}
        <FeedbackProvider>
          <PlannerData />
        </FeedbackProvider>
      </AppModeProvider>
    </ThemeProvider>
  );
}

/**
 * Loads your data, or the sample week's separate copy. The `key` makes every store load fresh
 * when you switch, so the two never mix.
 */
function PlannerData() {
  const { mode } = useAppMode();
  if (mode === 'loading') {
    return null;
  }
  return (
    <PlannerProvider key={mode}>
      <TodoProvider>
        <TimerProvider>
          <MorningProvider>
            <FavoritesProvider>
              {/* Sample mode never sends notifications or morning popups to whoever's phone it is. */}
              {mode === 'real' && <LeaveReminderScheduler />}
              {mode === 'real' && <MorningCheckIn />}
              <SessionMoverProvider>
                <FollowTripProvider>
                  <WelcomeGate>
                    <AppTabs />
                    <FeedbackButton />
                    <FeedbackForm />
                  </WelcomeGate>
                </FollowTripProvider>
              </SessionMoverProvider>
            </FavoritesProvider>
          </MorningProvider>
        </TimerProvider>
      </TodoProvider>
    </PlannerProvider>
  );
}
