import { useEffect, useEffectEvent, useState } from 'react';

export type LiveQuery<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'error'; message: string };

type QueryResult<T> = { key: string } & ({ data: T } | { message: string });

/**
 * Runs `fetcher` whenever `queryKey` changes (null means "don't fetch"), and again every
 * `refreshMs` if given. During a refresh the previous data stays on screen, and a failed
 * refresh keeps it rather than replacing good data with an error.
 */
export function useLiveQuery<T>(
  queryKey: string | null,
  fetcher: () => Promise<T>,
  refreshMs?: number,
): LiveQuery<T> {
  const [result, setResult] = useState<QueryResult<T> | null>(null);

  const runFetch = useEffectEvent((key: string, isCancelled: () => boolean) => {
    fetcher().then(
      (data) => !isCancelled() && setResult({ key, data }),
      (error: unknown) => {
        if (isCancelled()) {
          return;
        }
        const message = error instanceof Error ? error.message : 'Something went wrong.';
        setResult((previous) =>
          previous?.key === key && 'data' in previous ? previous : { key, message },
        );
      },
    );
  });

  useEffect(() => {
    if (queryKey === null) {
      return;
    }
    let cancelled = false;
    const isCancelled = () => cancelled;
    runFetch(queryKey, isCancelled);
    const timer =
      refreshMs === undefined
        ? undefined
        : setInterval(() => runFetch(queryKey, isCancelled), refreshMs);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [queryKey, refreshMs]);

  if (queryKey === null) {
    return { status: 'idle' };
  }
  if (result === null || result.key !== queryKey) {
    return { status: 'loading' };
  }
  return 'data' in result
    ? { status: 'ready', data: result.data }
    : { status: 'error', message: result.message };
}
