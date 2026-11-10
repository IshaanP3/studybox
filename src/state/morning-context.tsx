import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from 'react';

import { type MorningLog, notePlannedLeave, recordMorning } from '@/lib/prep-time';
import { loadMornings, saveMornings } from '@/lib/storage';

type MorningContextValue = {
  /** Logged mornings, or null while they load (or if they couldn't be). */
  logs: MorningLog[] | null;
  /** Saves an answer to the morning popup and resolves to the updated logs. */
  record: (answer: 'wake' | 'leave' | 'skip') => Promise<MorningLog[]>;
  /** Saves this morning's planned leave time, to compare with when you really left. */
  savePlannedLeave: (plannedLeaveAt: Date) => Promise<void>;
};

const MorningContext = createContext<MorningContextValue | null>(null);

/** Loads the "I'm up" and "Leaving now" times that teach the app your real prep time. */
export function MorningProvider({ children }: { children: ReactNode }) {
  const [logs, setLogs] = useState<MorningLog[] | null>(null);
  const latest = useRef<MorningLog[]>([]);

  useEffect(() => {
    let cancelled = false;
    loadMornings().then(
      (loaded) => {
        if (!cancelled) {
          latest.current = loaded;
          setLogs(loaded);
        }
      },
      // Without past mornings the typed prep time is used, and new answers start a fresh log.
      () => !cancelled && setLogs([]),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const record = async (answer: 'wake' | 'leave' | 'skip') => {
    const next = recordMorning(latest.current, new Date(), answer);
    await saveMornings(next);
    latest.current = next;
    setLogs(next);
    return next;
  };

  const savePlannedLeave = async (plannedLeaveAt: Date) => {
    const next = notePlannedLeave(latest.current, new Date(), plannedLeaveAt);
    await saveMornings(next);
    latest.current = next;
    setLogs(next);
  };

  return (
    <MorningContext.Provider value={{ logs, record, savePlannedLeave }}>
      {children}
    </MorningContext.Provider>
  );
}

export function useMornings(): MorningContextValue {
  const value = useContext(MorningContext);
  if (value === null) {
    throw new Error('useMornings must be used inside MorningProvider.');
  }
  return value;
}
