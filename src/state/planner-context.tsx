import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';

import { removeDuplicateClasses } from '@/lib/class-import';
import type { ClassMeeting, PlannerSettings } from '@/lib/schedule';
import type { SavedPlace } from '@/lib/places';
import { type Semester, withCancelled, withoutCancelled } from '@/lib/semester';
import {
  loadPlannerData,
  type PlannerData,
  saveClasses,
  savePlaces,
  saveSemester,
  saveSettings,
} from '@/lib/storage';

type PlannerState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | ({ status: 'ready' } & PlannerData);

type PlannerContextValue = {
  state: PlannerState;
  reload: () => void;
  addClasses: (meetings: Omit<ClassMeeting, 'id'>[]) => Promise<void>;
  updateClass: (id: string, meeting: Omit<ClassMeeting, 'id'>) => Promise<void>;
  removeClass: (id: string) => Promise<void>;
  removeAllClasses: () => Promise<void>;
  /** Saves the schedule without duplicate classes; resolves to how many were removed. */
  removeDuplicates: () => Promise<number>;
  updateSettings: (settings: PlannerSettings) => Promise<void>;
  /** Saves the list of saved places (replacing it). */
  setPlaces: (places: SavedPlace[]) => Promise<void>;
  /** Saves the semester's dates and days off (replacing them). */
  setSemester: (semester: Semester) => Promise<void>;
  /** Cancels one class on one date only; it meets as usual on every other date. */
  cancelClass: (classId: string, date: Date) => Promise<void>;
  /** Undo for cancelClass. */
  undoCancel: (classId: string, date: Date) => Promise<void>;
};

const PlannerContext = createContext<PlannerContextValue | null>(null);

function newClassId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Loads saved classes and settings once and shares them with every tab. */
export function PlannerProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PlannerState>({ status: 'loading' });
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    loadPlannerData().then(
      (data) => !cancelled && setState({ status: 'ready', ...data }),
      () =>
        !cancelled &&
        setState({
          status: 'error',
          message: "Your saved classes and settings couldn't be loaded.",
        }),
    );
    return () => {
      cancelled = true;
    };
  }, [loadAttempt]);

  const reload = useCallback(() => {
    setState({ status: 'loading' });
    setLoadAttempt((attempt) => attempt + 1);
  }, []);

  const readyData = state.status === 'ready' ? state : null;

  const addClasses = async (meetings: Omit<ClassMeeting, 'id'>[]) => {
    if (!readyData) {
      return;
    }
    // A class that's already saved (same days, times, and building) isn't added twice.
    const classes = removeDuplicateClasses([
      ...readyData.classes,
      ...meetings.map((meeting) => ({ ...meeting, id: newClassId() })),
    ]);
    await saveClasses(classes);
    setState({ ...readyData, classes });
  };

  const updateClass = async (id: string, meeting: Omit<ClassMeeting, 'id'>) => {
    if (!readyData) {
      return;
    }
    const classes = readyData.classes.map((existing) =>
      existing.id === id ? { ...meeting, id } : existing,
    );
    await saveClasses(classes);
    setState({ ...readyData, classes });
  };

  const removeDuplicates = async () => {
    if (!readyData) {
      return 0;
    }
    const classes = removeDuplicateClasses(readyData.classes);
    await saveClasses(classes);
    setState({ ...readyData, classes });
    return readyData.classes.length - classes.length;
  };

  const removeAllClasses = async () => {
    if (!readyData) {
      return;
    }
    await saveClasses([]);
    setState({ ...readyData, classes: [] });
  };

  const removeClass = async (id: string) => {
    if (!readyData) {
      return;
    }
    const classes = readyData.classes.filter((meeting) => meeting.id !== id);
    await saveClasses(classes);
    setState({ ...readyData, classes });
  };

  const updateSettings = async (settings: PlannerSettings) => {
    if (!readyData) {
      return;
    }
    await saveSettings(settings);
    setState({ ...readyData, settings });
  };

  const setPlaces = async (places: SavedPlace[]) => {
    if (!readyData) {
      return;
    }
    await savePlaces(places);
    setState({ ...readyData, places });
  };

  const setSemester = async (semester: Semester) => {
    if (!readyData) {
      return;
    }
    await saveSemester(semester);
    setState({ ...readyData, semester });
  };

  const cancelClass = async (classId: string, date: Date) => {
    if (readyData) {
      await setSemester(withCancelled(readyData.semester, classId, date));
    }
  };

  const undoCancel = async (classId: string, date: Date) => {
    if (readyData) {
      await setSemester(withoutCancelled(readyData.semester, classId, date));
    }
  };

  return (
    <PlannerContext.Provider
      value={{
        state,
        reload,
        addClasses,
        updateClass,
        removeClass,
        removeAllClasses,
        removeDuplicates,
        updateSettings,
        setPlaces,
        setSemester,
        cancelClass,
        undoCancel,
      }}>
      {children}
    </PlannerContext.Provider>
  );
}

export function usePlanner(): PlannerContextValue {
  const value = useContext(PlannerContext);
  if (value === null) {
    throw new Error('usePlanner must be used inside PlannerProvider.');
  }
  return value;
}
