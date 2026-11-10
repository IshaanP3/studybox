import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from 'react';

import { type FeedbackDraft, type FeedbackEntry, sortFeedback } from '@/lib/feedback';
import { loadFeedback, saveFeedback } from '@/lib/storage';

type FeedbackContextValue = {
  /** Every entry, newest first, or null while loading. */
  entries: FeedbackEntry[] | null;
  add: (draft: FeedbackDraft) => Promise<void>;
  remove: (id: string) => Promise<void>;
  /** Opens the feedback form, about a given screen. */
  openForm: (screen?: FeedbackDraft['screen']) => void;
  /** The screen the open form is about, or null when it's closed. */
  formScreen: FeedbackDraft['screen'] | null;
  closeForm: () => void;
};

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

/** Feedback from classmates, kept on this phone, plus whether the form is open. */
export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<FeedbackEntry[] | null>(null);
  const [formScreen, setFormScreen] = useState<FeedbackDraft['screen'] | null>(null);
  const latest = useRef<FeedbackEntry[]>([]);

  useEffect(() => {
    let cancelled = false;
    loadFeedback().then(
      (loaded) => {
        if (!cancelled) {
          latest.current = loaded;
          setEntries(sortFeedback(loaded));
        }
      },
      () => !cancelled && setEntries([]),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const store = async (next: FeedbackEntry[]) => {
    await saveFeedback(next);
    latest.current = next;
    setEntries(sortFeedback(next));
  };

  const add = (draft: FeedbackDraft) =>
    store([
      ...latest.current,
      {
        ...draft,
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        at: new Date().toISOString(),
      },
    ]);

  const remove = (id: string) => store(latest.current.filter((entry) => entry.id !== id));

  return (
    <FeedbackContext.Provider
      value={{
        entries,
        add,
        remove,
        formScreen,
        openForm: (screen = 'Other') => setFormScreen(screen),
        closeForm: () => setFormScreen(null),
      }}>
      {children}
    </FeedbackContext.Provider>
  );
}

export function useFeedback(): FeedbackContextValue {
  const value = useContext(FeedbackContext);
  if (value === null) {
    throw new Error('useFeedback must be used inside FeedbackProvider.');
  }
  return value;
}
