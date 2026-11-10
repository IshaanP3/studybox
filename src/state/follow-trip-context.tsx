import { createContext, type ReactNode, useContext, useState } from 'react';

import type { FollowedTrip, FollowStage } from '@/lib/follow-trip';

type FollowTripContextValue = {
  /** The bus trip being followed on the Map, or null when not following one. */
  trip: FollowedTrip | null;
  stage: FollowStage;
  follow: (trip: FollowedTrip) => void;
  setStage: (stage: FollowStage) => void;
  stop: () => void;
};

const FollowTripContext = createContext<FollowTripContextValue | null>(null);

/** The bus trip picked on the Day tab to follow on the Map, and which step of it you're on. */
export function FollowTripProvider({ children }: { children: ReactNode }) {
  const [trip, setTrip] = useState<FollowedTrip | null>(null);
  const [stage, setStage] = useState<FollowStage>('to-stop');
  return (
    <FollowTripContext.Provider
      value={{
        trip,
        stage,
        follow: (next) => {
          setTrip(next);
          setStage('to-stop');
        },
        setStage,
        stop: () => setTrip(null),
      }}>
      {children}
    </FollowTripContext.Provider>
  );
}

export function useFollowTrip(): FollowTripContextValue {
  const value = useContext(FollowTripContext);
  if (value === null) {
    throw new Error('useFollowTrip must be used inside FollowTripProvider.');
  }
  return value;
}
