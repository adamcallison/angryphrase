import type { AppState } from '../../app/state/state';
import type { AnyIntent } from '../../app/state/intents';
import type { PlayerIntent } from '../../player/state/intents';
import type { SettingsState, ThemePreference } from '../../app/state/settings';
import { reduceApp } from '../../app/state/reducer';
import { applyEventsToApp } from '../../app/state/effects';
import type { DomainEvent, ConfirmableIntent } from '../../domain/notifications/Event';
import type { Toast } from '../../domain/notifications/Toast';
import type { ModalRequest } from '../../domain/notifications/Event';
import type { StoragePort } from '../../domain/ports/ports';
import type { DownloadPort } from '../../domain/ports/ports';
import type { FilePickPort } from '../../domain/ports/ports';
import type { UrlLoadPort } from '../../domain/ports/ports';
import type { PuzzleKey } from '../../domain/puzzle/PuzzleKey';
import type { BuilderState } from '../../builder/state/state';
import type { PlayerState } from '../../player/state/state';
import type { Rng } from '../../domain/rng/Rng';
import type { EpochMs } from '../../domain/time/EpochMs';
import { createPersistenceScheduler, type PersistenceScheduler } from './persistenceScheduler';
import { parsePlayerProgress } from './persistenceCodec';
import {
  createBuilderAutosavePolicy,
  createPlayerPersistencePolicy,
  createRouteChangePolicy,
  createSettingsSyncPolicy,
  type DispatchPolicy,
} from './dispatchPolicies';

export type AppDeps = { rng: Rng; now: () => EpochMs };
export type AppPorts = { storage: StoragePort; download: DownloadPort; filePick: FilePickPort; urlLoad: UrlLoadPort };
export type LandingActions = { build(): void; play(): void };
export type HeaderActions = { home(): void; openSettings(): void };
export type SettingsActions = { setTheme(theme: ThemePreference): void; close(): void };

export type AppStore = {
  getRoute(): AppState['route'];
  getToasts(): Toast[];
  getModal(): ModalRequest | null;
  getPendingConfirmIntent(): ConfirmableIntent | null;
  getBuilder(): BuilderState;
  getPlayer(): PlayerState;
  getSettings(): SettingsState;
  getSettingsOpen(): boolean;
  getSaveHealth(): { builder: boolean; player: boolean };
  getScheduler(): PersistenceScheduler;
  getPorts(): AppPorts;
  dispatch(intent: AnyIntent): void;
};

export function createAppStore(
  initial: AppState,
  deps: AppDeps,
  ports: AppPorts,
  options?: {
    persistenceDebounceMs?: number;
    onRouteChange?: (route: AppState['route']) => void;
    onSettingsChange?: (settings: SettingsState) => void;
  },
): AppStore {
  let state: AppState = $state(initial);
  let activeQueue: AnyIntent[] | null = null;

  function dispatch(intent: AnyIntent): void {
    if (activeQueue !== null) {
      activeQueue.push(intent);
      return;
    }
    const d = deps;
    let s: AppState = state;
    activeQueue = [intent];
    try {
      while (activeQueue.length > 0) {
        const batch = activeQueue.splice(0);
        for (const next of batch) {
          const modalWasOpen = s.modal !== null;
          // One pre-intent snapshot: the post-dispatch slice-comparison
          // policies below key on this object's builder/player/settings
          // slices (by reference) and its route (by value).
          const before = s;
          const result = reduceApp(s, next, d);
          const folded = applyEventsToApp(result.state, result.events, d);
          s = folded.state;
          // Any dispatch while a modal is open closes it. The UI invariant from
          // architecture.md §5 (Confirmation modals as state) says other guarded controls are disabled while a
          // modal is open, so the only legal dispatches are cancel-modal or the
          // stashed confirm intent — both of which must clear the modal state.
          if (modalWasOpen) {
            s = { ...s, modal: null, pendingConfirmIntent: null };
          }
          state = s;
          // Post-dispatch slice-comparison policies, in the loop's original
          // statement order. Load-bearing ordering: these run BEFORE the
          // leftover-external-event loop below, so a
          // clear-builder-storage / clear-player-storage event cancels a
          // pending save deterministically (architecture.md §8).
          for (const policy of policies) {
            policy(before, s);
          }
          for (const event of folded.leftoverEvents) {
            const followup = performExternalEvent(event);
            if (followup !== null) {
              activeQueue.push(followup);
            }
          }
        }
      }
    } finally {
      activeQueue = null;
    }
  }

  function performExternalEvent(event: DomainEvent): AnyIntent | null {
    switch (event.kind) {
      case 'download': {
        const err = ports.download.download(event.filename, event.content);
        if (err !== null) {
          console.warn('appStore: download failed', err);
          return { kind: 'report-download-failure' };
        }
        return null;
      }
      case 'clear-builder-storage': {
        scheduler.clearBuilder();
        return null;
      }
      case 'clear-player-storage': {
        scheduler.clearPlayer(event.key);
        return null;
      }
      case 'load-player-progress': {
        return handleLoadPlayerProgress(event.key);
      }
      case 'toast':
      case 'modal-request':
        return null;
    }
  }

  function handleLoadPlayerProgress(key: PuzzleKey): PlayerIntent | null {
    const result = ports.storage.loadPlayerProgress(key);
    if (result.kind !== 'loaded') {
      // 'absent' is silent. 'failed' was already warned once by localStoragePort;
      // user-visible behaviour stays silent (corrupt progress is dropped silently).
      return null;
    }
    const parsed = parsePlayerProgress(result.value);
    if (parsed === null) {
      console.warn('appStore: parsePlayerProgress returned null (corrupt progress dropped)');
      return null;
    }
    const intent: PlayerIntent = {
      kind: 'apply-loaded-progress',
      target: 'player',
      playerLetters: parsed.playerLetters,
      savedGridSize: parsed.gridSize,
    };
    return intent;
  }

  const scheduler = createPersistenceScheduler(
    ports.storage,
    options?.persistenceDebounceMs ?? 400,
    (slice, err) => {
      if (err !== null) {
        console.warn(
          slice === 'builder'
            ? 'appStore: builder persistence write failed'
            : 'appStore: player persistence write failed',
          err,
        );
      }
      // Success dispatches too — the reducer's no-op guard makes it inert on the common path.
      dispatch(
        slice === 'builder'
          ? { kind: 'report-builder-save-result', ok: err === null }
          : { kind: 'report-player-save-result', ok: err === null },
      );
    },
  );

  // The dispatch loop's post-dispatch slice-comparison policies, registered
  // in the loop's original statement order (builder → player → settings →
  // route). The factories close over what they need; nothing runs at module
  // scope and no policy holds state of its own.
  const policies: DispatchPolicy[] = [
    createBuilderAutosavePolicy(scheduler),
    createPlayerPersistencePolicy(scheduler),
    createSettingsSyncPolicy(ports.storage, options?.onSettingsChange),
    createRouteChangePolicy(options?.onRouteChange),
  ];

  const store: AppStore = {
    getRoute() {
      return state.route;
    },
    getToasts() {
      return state.toasts;
    },
    getModal() {
      return state.modal;
    },
    getPendingConfirmIntent() {
      return state.pendingConfirmIntent;
    },
    getBuilder() {
      return state.builder;
    },
    getPlayer() {
      return state.player;
    },
    getSettings() {
      return state.settings;
    },
    getSettingsOpen() {
      return state.settingsOpen;
    },
    getSaveHealth() {
      return { builder: state.builderSaveFailed, player: state.playerSaveFailed };
    },
    getScheduler() {
      return scheduler;
    },
    getPorts(): AppPorts {
      return ports;
    },
    dispatch,
  };

  // Boot progress-load hook: boot.ts restores the solving puzzle from the
  // session blob; the saved letters re-attach through the same single
  // construction site the import path uses — the store stays the sole minter
  // of apply-loaded-progress intents (architecture.md §8). Absent, failed or
  // corrupt progress leaves the booted solving state pristine. The read is
  // deliberately from `initial` (a plain value, not the $state cell): it is an
  // initial-value read by design, and no dispatch has run yet — which is also
  // why it stays warning-free.
  if (initial.player.phase === 'solving') {
    const followup = handleLoadPlayerProgress(initial.player.puzzle.key);
    if (followup !== null) {
      dispatch(followup);
    }
  }

  return store;
}
