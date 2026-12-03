import type { ReactNode } from 'react';

import { Welcome } from '@/components/welcome';
import { useAppMode } from '@/state/app-mode-context';
import { usePlanner } from '@/state/planner-context';

/**
 * Shows the welcome cards on a fresh install (no classes, no home) or when opened again from
 * Settings; otherwise shows the app.
 */
export function WelcomeGate({ children }: { children: ReactNode }) {
  const { mode, welcomeSeen, replayingWelcome } = useAppMode();
  const { state } = usePlanner();
  if (replayingWelcome) {
    return <Welcome />;
  }
  if (mode === 'real' && welcomeSeen === false && state.status === 'loading') {
    return null; // Wait to know whether this is a fresh install, so the tabs don't flash first.
  }
  const isEmpty =
    state.status === 'ready' &&
    state.classes.length === 0 &&
    state.settings.homeAddress.trim() === '';
  if (mode === 'real' && welcomeSeen === false && isEmpty) {
    return <Welcome />;
  }
  return <>{children}</>;
}
