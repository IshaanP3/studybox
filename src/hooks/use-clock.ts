import { useEffect, useState } from 'react';

/** The current time, updated every `tickMs`, so "open", "until", and countdowns stay current. */
export function useClock(tickMs: number): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), tickMs);
    return () => clearInterval(timer);
  }, [tickMs]);
  return now;
}
