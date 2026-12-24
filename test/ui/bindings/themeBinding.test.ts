// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AppState } from '../../../src/app/state/state';
import type { AppState as AppStateType } from '../../../src/app/state/state';
import type { ThemePreference } from '../../../src/app/state/settings';
import { createAppStore, type AppPorts, type AppStore } from '../../../src/ui/bindings/appStore.svelte';
import { installThemeBinding, syncThemeToSettings } from '../../../src/ui/bindings/themeBinding';
import { InMemoryStoragePort } from '../../fakes/InMemoryStoragePort';
import { StubDownloadPort } from '../../fakes/StubDownloadPort';
import { SeededRng } from '../../fakes/SeededRng';
import { FakeClock } from '../../fakes/FakeClock';
import { GridSize } from '../../../src/domain/grid/GridSize';
import { PuzzleKey } from '../../../src/domain/puzzle/PuzzleKey';

function makePorts(): AppPorts {
  return {
    storage: new InMemoryStoragePort(),
    download: new StubDownloadPort(),
    filePick: { pickFile: async () => ({ kind: 'picked', text: '' }), readDroppedFile: async () => ({ kind: 'read', text: '' }) },
    urlLoad: { load: async () => ({ kind: 'failed', error: new Error('url load stub') }) },
  };
}

// The main.ts wiring, mirrored: the store's onSettingsChange callback closes
// over the store and re-reads it, so the theme can never desync from state.
function makeStore(theme: ThemePreference): AppStore {
  const fakeClock = new FakeClock(0);
  const blank = AppState.blank(GridSize.of(15), PuzzleKey.generate(new SeededRng(42)));
  const initial: AppStateType = { ...blank, settings: { theme } };
  let store: AppStore | null = null;
  const created = createAppStore(
    initial,
    { rng: new SeededRng(42), now: () => fakeClock.now() },
    makePorts(),
    {
      onSettingsChange: () => {
        if (store !== null) syncThemeToSettings(store);
      },
    },
  );
  store = created;
  return created;
}

// jsdom does not usefully implement matchMedia, so every case stubs it. The
// fake supports the surface themeBinding touches — `matches` plus
// add/removeEventListener — and `flipSystem()` flips the match and fires the
// registered change listeners, standing in for a live OS preference flip.
type FakeMediaQueryList = {
  matches: boolean;
  addEventListener(type: 'change', listener: () => void): void;
  removeEventListener(type: 'change', listener: () => void): void;
};

function stubMatchMedia(initialMatches: boolean): { mql: FakeMediaQueryList; flipSystem(): void } {
  const listeners: Array<() => void> = [];
  const mql: FakeMediaQueryList = {
    matches: initialMatches,
    addEventListener: (_type, listener) => {
      listeners.push(listener);
    },
    removeEventListener: (_type, listener) => {
      const index = listeners.indexOf(listener);
      if (index !== -1) listeners.splice(index, 1);
    },
  };
  vi.stubGlobal('matchMedia', () => mql);
  return {
    mql,
    flipSystem: () => {
      mql.matches = !mql.matches;
      for (const listener of [...listeners]) listener();
    },
  };
}

describe('themeBinding', () => {
  beforeEach(() => {
    document.documentElement.classList.remove('dark');
  });

  afterEach(() => {
    document.documentElement.classList.remove('dark');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('applies the dark class to <html> for a dark preference', () => {
    // The named mode wins even when the system preference reads light.
    stubMatchMedia(false);
    const store = makeStore('dark');
    installThemeBinding(store);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('applies no dark class for a light preference', () => {
    // The named mode wins even when the system preference reads dark.
    stubMatchMedia(true);
    const store = makeStore('light');
    installThemeBinding(store);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('system defers to a dark system preference', () => {
    stubMatchMedia(true);
    const store = makeStore('system');
    installThemeBinding(store);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('system defers to a light system preference', () => {
    stubMatchMedia(false);
    const store = makeStore('system');
    installThemeBinding(store);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('unavailable matchMedia resolves light', () => {
    vi.stubGlobal('matchMedia', undefined);
    const store = makeStore('system');
    installThemeBinding(store);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('syncThemeToSettings re-applies after a set-theme dispatch', () => {
    stubMatchMedia(false);
    const store = makeStore('system');
    installThemeBinding(store);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    store.dispatch({ kind: 'set-theme', theme: 'dark' });
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    store.dispatch({ kind: 'set-theme', theme: 'light' });
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('re-applies on a system change event while the preference is system', () => {
    const { flipSystem } = stubMatchMedia(false);
    const store = makeStore('system');
    installThemeBinding(store);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    flipSystem();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('a named preference ignores a system change event', () => {
    const { flipSystem } = stubMatchMedia(false);
    const store = makeStore('dark');
    installThemeBinding(store);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    // resolveTheme makes the named modes ignore the boolean, so the
    // unconditional re-run leaves the class alone through both flips.
    flipSystem();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    flipSystem();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('the disposer removes the change listener', () => {
    const { flipSystem } = stubMatchMedia(false);
    const store = makeStore('system');
    const stop = installThemeBinding(store);
    stop();
    flipSystem();
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });
});
