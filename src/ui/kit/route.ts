import { useSyncExternalStore } from 'react';

export const ROUTES = ['start', 'builder', 'viewer', 'room', 'approval'] as const;
export type Route = (typeof ROUTES)[number];

export function parseRoute(hash: string): Route | null {
  const name = hash.replace(/^#\/?/, '').split(/[/?]/)[0];
  return (ROUTES as readonly string[]).includes(name) ? (name as Route) : null;
}

/** Go to a screen, such as navigate('builder'). */
export function navigate(route: Route): void {
  window.location.hash = `#/${route}`;
}

function subscribe(cb: () => void) {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
}

/** The current screen from the URL hash. Unknown hashes give null. */
export function useRoute(): Route | null {
  return useSyncExternalStore(subscribe, () => parseRoute(window.location.hash), () => null);
}
