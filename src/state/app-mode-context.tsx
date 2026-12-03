import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';

import { SAMPLE_HALL_INFO, sampleDiningDollars, sampleWeek } from '@/lib/sample-data';
import {
  loadSampleMode,
  loadWelcomeSeen,
  saveClasses,
  saveDiningDollars,
  saveHallInfo,
  saveMornings,
  savePlaces,
  saveSampleMode,
  saveSettings,
  saveTodos,
  saveWelcomeSeen,
  setSampleStorage,
} from '@/lib/storage';

/** "sample" shows a made-up student's week, kept apart from your real data. */
export type AppMode = 'loading' | 'real' | 'sample';

type AppModeContextValue = {
  mode: AppMode;
  /** Whether the welcome cards were already seen (null while loading). */
  welcomeSeen: boolean | null;
  /** Fills a separate copy of the app with a fresh sample week and switches to it. */
  enterSample: () => Promise<void>;
  /** Switches back to your real data, exactly as it was. */
  exitSample: () => Promise<void>;
  /** Closes the welcome cards for good. */
  finishWelcome: () => Promise<void>;
  /** True while the welcome cards are open again from Settings. */
  replayingWelcome: boolean;
  /** Opens the welcome cards again without touching any saved data. */
  showWelcomeAgain: () => void;
};

const AppModeContext = createContext<AppModeContextValue | null>(null);

/** Decides whether the app shows your real data or the sample week. */
export function AppModeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<AppMode>('loading');
  const [welcomeSeen, setWelcomeSeen] = useState<boolean | null>(null);
  const [replayingWelcome, setReplayingWelcome] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadSampleMode(), loadWelcomeSeen()]).then(
      ([sample, seen]) => {
        if (!cancelled) {
          setSampleStorage(sample);
          setWelcomeSeen(seen);
          setMode(sample ? 'sample' : 'real');
        }
      },
      () => {
        if (!cancelled) {
          setWelcomeSeen(true);
          setMode('real');
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const enterSample = async () => {
    // Every save below goes to the sample copy; your real data isn't read or written.
    setSampleStorage(true);
    const week = sampleWeek(new Date());
    await Promise.all([
      saveClasses(week.classes),
      savePlaces(week.places),
      saveSettings(week.settings),
      saveTodos(week.todos),
      saveMornings([]),
      saveDiningDollars(sampleDiningDollars(new Date())),
      saveHallInfo(SAMPLE_HALL_INFO),
      saveSampleMode(true),
      saveWelcomeSeen(),
    ]);
    setWelcomeSeen(true);
    setReplayingWelcome(false);
    setMode('sample');
  };

  const exitSample = async () => {
    setSampleStorage(false);
    await saveSampleMode(false);
    setMode('real');
  };

  const finishWelcome = async () => {
    await saveWelcomeSeen();
    setWelcomeSeen(true);
    setReplayingWelcome(false);
  };

  const showWelcomeAgain = () => setReplayingWelcome(true);

  return (
    <AppModeContext.Provider
      value={{
        mode,
        welcomeSeen,
        enterSample,
        exitSample,
        finishWelcome,
        replayingWelcome,
        showWelcomeAgain,
      }}>
      {children}
    </AppModeContext.Provider>
  );
}

export function useAppMode(): AppModeContextValue {
  const value = useContext(AppModeContext);
  if (value === null) {
    throw new Error('useAppMode must be used inside AppModeProvider.');
  }
  return value;
}
