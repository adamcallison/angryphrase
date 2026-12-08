import type { AppState } from '../../app/state/state';
import type { AppStore } from './appStore.svelte';

// The two halves of URL↔route sync never see each other: writes go through
// history.pushState (which fires no hashchange), reads listen to hashchange
// (which fires on Back/Forward and manual URL edits, but not on our writes).

function routeFromHash(hash: string): AppState['route'] | null {
  if (hash === '' || hash === '#/') return 'landing';
  if (hash === '#/build') return 'build';
  if (hash === '#/play') return 'play';
  return null;
}

export function syncHashToRoute(route: AppState['route']): void {
  // Guard: when the URL already shows this route, write nothing — this is
  // what makes the boot handshake write-free (main.ts wires onRouteChange
  // before installHashRouting runs, so the initial hash-driven dispatch
  // calls back with a hash that already matches).
  if (routeFromHash(location.hash) === route) return;
  history.pushState(null, '', route === 'landing' ? location.pathname + location.search : '#/' + route);
}

export function installHashRouting(store: AppStore): () => void {
  // The reducer stays the single owner of route changes: hash reads dispatch
  // navigate intents, they never write state directly. Unrecognized hashes
  // dispatch nothing and never rewrite the URL.
  function dispatchFromHash(): void {
    const route = routeFromHash(location.hash);
    if (route === null || route === store.getRoute()) return;
    store.dispatch({ kind: 'navigate', route });
  }
  dispatchFromHash();
  window.addEventListener('hashchange', dispatchFromHash);
  return () => window.removeEventListener('hashchange', dispatchFromHash);
}
