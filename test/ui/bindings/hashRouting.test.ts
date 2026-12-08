// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AppState } from '../../../src/app/state/state';
import type { AppState as AppStateType } from '../../../src/app/state/state';
import { createAppStore, type AppPorts, type AppStore } from '../../../src/ui/bindings/appStore.svelte';
import { installHashRouting, syncHashToRoute } from '../../../src/ui/bindings/hashRouting';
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

function makeInitial(overrides?: Partial<AppStateType>): AppStateType {
  const blank = AppState.blank(GridSize.of(15), PuzzleKey.generate(new SeededRng(42)));
  return { ...blank, ...overrides };
}

function makeStore(initial: AppStateType): AppStore {
  const fakeClock = new FakeClock(0);
  return createAppStore(
    initial,
    { rng: new SeededRng(42), now: () => fakeClock.now() },
    makePorts(),
    { onRouteChange: syncHashToRoute },
  );
}

// jsdom fires hashchange asynchronously; resolving on the event itself gives
// install()'s own listener (registered earlier) a deterministic chance to run
// before the awaiting assertion.
function nextHashchange(): Promise<void> {
  return new Promise((resolve) => {
    window.addEventListener('hashchange', () => resolve(), { once: true });
  });
}

describe('hashRouting', () => {
  let dispose: (() => void) | null = null;

  beforeEach(() => {
    history.replaceState(null, '', '/');
  });

  afterEach(() => {
    dispose?.();
    dispose = null;
    history.replaceState(null, '', '/');
    vi.restoreAllMocks();
  });

  it('hashRouting: install with #/build boots the store to the build route', () => {
    history.replaceState(null, '', '/#/build');
    const pushStateSpy = vi.spyOn(history, 'pushState');
    const store = makeStore(makeInitial());
    dispose = installHashRouting(store);
    expect(store.getRoute()).toBe('build');
    expect(location.hash).toBe('#/build');
    // The boot handshake is write-free: the callback sees a hash that already
    // matches, so no history entry is pushed.
    expect(pushStateSpy).not.toHaveBeenCalled();
  });

  it('hashRouting: install with #/play boots to the play route', () => {
    history.replaceState(null, '', '/#/play');
    const store = makeStore(makeInitial());
    dispose = installHashRouting(store);
    expect(store.getRoute()).toBe('play');
  });

  it('hashRouting: install with no hash leaves the landing route', () => {
    const store = makeStore(makeInitial());
    dispose = installHashRouting(store);
    expect(store.getRoute()).toBe('landing');
    expect(location.hash).toBe('');
  });

  it('hashRouting: install with #/ (bare) is landing', () => {
    history.replaceState(null, '', '#/');
    const store = makeStore(makeInitial());
    dispose = installHashRouting(store);
    expect(store.getRoute()).toBe('landing');
  });

  it('hashRouting: install with an unrecognized hash stays on landing and leaves the URL untouched', () => {
    history.replaceState(null, '', '/#/Build');
    const store = makeStore(makeInitial());
    dispose = installHashRouting(store);
    expect(store.getRoute()).toBe('landing');
    expect(location.hash).toBe('#/Build');
  });

  it('hashRouting: syncHashToRoute pushes the screen hash on in-app navigation', () => {
    history.replaceState(null, '', '/builder?tab=1');
    const store = makeStore(makeInitial());
    store.dispatch({ kind: 'navigate', route: 'build' });
    expect(location.hash).toBe('#/build');
    store.dispatch({ kind: 'navigate', route: 'play' });
    expect(location.hash).toBe('#/play');
    store.dispatch({ kind: 'navigate', route: 'landing' });
    expect(location.hash).toBe('');
    expect(location.pathname).toBe('/builder');
    expect(location.search).toBe('?tab=1');
  });

  it('hashRouting: syncHashToRoute pushes nothing when the URL already shows the route', () => {
    history.replaceState(null, '', '/#/build');
    const pushStateSpy = vi.spyOn(history, 'pushState');
    const store = makeStore(makeInitial());
    store.dispatch({ kind: 'navigate', route: 'build' });
    expect(store.getRoute()).toBe('build');
    expect(pushStateSpy).not.toHaveBeenCalled();
  });

  it('hashRouting: a hashchange event navigates the store', async () => {
    const store = makeStore(makeInitial());
    dispose = installHashRouting(store);
    location.hash = '#/play';
    await vi.waitFor(() => {
      expect(store.getRoute()).toBe('play');
    });
  });

  it('hashRouting: clearing the hash navigates back to landing', async () => {
    const store = makeStore(makeInitial());
    dispose = installHashRouting(store);
    location.hash = '#/build';
    await vi.waitFor(() => {
      expect(store.getRoute()).toBe('build');
    });
    location.hash = '';
    await vi.waitFor(() => {
      expect(store.getRoute()).toBe('landing');
    });
  });

  it('hashRouting: an unrecognized hashchange dispatches nothing', async () => {
    const store = makeStore(makeInitial());
    dispose = installHashRouting(store);
    const dispatchSpy = vi.spyOn(store, 'dispatch');
    const fired = nextHashchange();
    location.hash = '#/nope';
    await fired;
    expect(dispatchSpy).not.toHaveBeenCalled();
  });

  it('hashRouting: the disposer removes the hashchange listener', async () => {
    const store = makeStore(makeInitial());
    const stop = installHashRouting(store);
    stop();
    const fired = nextHashchange();
    location.hash = '#/play';
    await fired;
    expect(store.getRoute()).toBe('landing');
  });

  it('hashRouting: a hashchange while a confirm modal is open clears the modal and navigates', async () => {
    const store = makeStore(
      makeInitial({
        route: 'build',
        modal: { kind: 'confirm-design-switch' },
        pendingConfirmIntent: { target: 'builder', kind: 'confirm-switch-to-design' },
      }),
    );
    history.replaceState(null, '', '/#/build');
    dispose = installHashRouting(store);
    // The hash matches the current route, so the boot read dispatches nothing
    // and the modal survives until the hashchange below.
    expect(store.getModal()?.kind).toBe('confirm-design-switch');
    location.hash = '';
    await vi.waitFor(() => {
      expect(store.getRoute()).toBe('landing');
    });
    expect(store.getModal()).toBeNull();
    expect(store.getPendingConfirmIntent()).toBeNull();
  });
});
