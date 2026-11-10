import { useState } from 'react';

import { useLiveQuery } from '@/hooks/use-live-query';
import {
  type CommuteRoute,
  fetchCommuteRoute,
  forgetCommuteRoute,
  type RouteRequest,
  routeCacheKey,
} from '@/lib/google-routes';

const GOOGLE_MAPS_API_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ?? '';

export type CommuteRouteState =
  | { status: 'missing-key' }
  | { status: 'loading' }
  | { status: 'ready'; route: CommuteRoute }
  | { status: 'error'; message: string };

/**
 * A Google Maps route, refetched when the request changes or on retry. A null request asks for
 * nothing and stays loading.
 */
export function useCommuteRoute(request: RouteRequest | null): {
  routeState: CommuteRouteState;
  retry: () => void;
} {
  const [attempt, setAttempt] = useState(0);
  const hasKey = GOOGLE_MAPS_API_KEY !== '';
  const query = useLiveQuery(
    hasKey && request !== null ? `${routeCacheKey(request)}#${attempt}` : null,
    () =>
      request === null
        ? Promise.reject(new Error('No route was asked for.'))
        : fetchCommuteRoute(request, GOOGLE_MAPS_API_KEY),
  );

  const retry = () => {
    if (request !== null) {
      forgetCommuteRoute(request);
    }
    setAttempt((count) => count + 1);
  };

  if (!hasKey) {
    return { routeState: { status: 'missing-key' }, retry };
  }
  switch (query.status) {
    case 'ready':
      return { routeState: { status: 'ready', route: query.data }, retry };
    case 'error':
      return { routeState: query, retry };
    default:
      return { routeState: { status: 'loading' }, retry };
  }
}
