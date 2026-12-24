import type { AppStore } from './appStore.svelte';
import { resolveTheme } from '../../app/state/settings';

// This module is the single owner of theme application: every path that
// touches the `dark` class on <html> goes through here. The class is the one
// toggle every --c-* variable hangs off (Tailwind darkMode: 'class'), and
// app.css's `.dark` selector owns `color-scheme: dark` with it, so form
// controls and scrollbars follow the same flip.

function systemPrefersDark(): boolean {
  // Guarded read: matchMedia unavailable or throwing resolves light — the
  // human's 2026-12-24 fallback decision ("system where readable, light
  // otherwise"). window.matchMedia is read fresh on every call, never cached,
  // so a changed environment (or a test stub) is always seen.
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

export function syncThemeToSettings(store: AppStore): void {
  // Re-reads the store rather than taking the settings value, so a caller
  // cannot desync from state. classList.toggle(force) is idempotent and
  // writes nothing when the class already matches the resolved theme.
  const resolved = resolveTheme(store.getSettings().theme, systemPrefersDark());
  document.documentElement.classList.toggle('dark', resolved === 'dark');
}

export function installThemeBinding(store: AppStore): () => void {
  // Boot application.
  syncThemeToSettings(store);
  // The same guarded path as systemPrefersDark: when matchMedia is
  // unavailable there is no listener to register and the disposer is a
  // no-op. A live OS preference flip re-runs the sync unconditionally —
  // resolveTheme makes the named modes ignore the boolean, so an ungated
  // re-run is correct and simpler than gating on 'system'. Returns the
  // disposer (unused in production — a page-lifetime listener, hashRouting's
  // class; unit tests use it).
  try {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (): void => {
      syncThemeToSettings(store);
    };
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  } catch {
    return () => {};
  }
}
