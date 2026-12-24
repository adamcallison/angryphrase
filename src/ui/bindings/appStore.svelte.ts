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
import { parsePlayerProgress, serializeAppSettings } from './persistenceCodec';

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
          const previousBuilder = state.builder;
          const previousPlayer = state.player;
          // Route snapshot taken per intent, like the builder/player snapshots
          // above, so the notification below fires only on a value change.
          const previousRoute = state.route;
          // Settings snapshot, same per-intent idiom: the write and the
          // callback below key on a NEW slice reference (§8).
          const previousSettings = state.settings;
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
          // Autosave: schedule before processing leftover external events so that
          // a clear-builder-storage / clear-player-storage event cancels the
          // pending save deterministically (architecture.md §8).
          if (state.builder !== previousBuilder) {
            scheduler.scheduleBuilderSave(state.builder);
          }
          if (state.player !== previousPlayer) {
            const player = state.player;
            // Player persistence policy at the dispatch seam — the same
            // ownership class as the builder autosave above: a
            // state-comparison policy, not a DomainEvent kind. Two invariants
            // hold by construction at this one comparison site, so every
            // current and future intent that flips the phase is covered
            // without any reducer emitting a new event:
            // (1) the session blob exists ⟺ the player slice is solving
            //     (import-puzzle success enters; import-new-puzzle leaves,
            //     clearing the session but NOT the keyed progress blob;
            //     confirm-reset-player is solving→solving, so the session
            //     stays and only the progress is cleared via its existing
            //     event);
            // (2) the progress blob of an exited puzzle reflects the latest
            //     solving state at the exit dispatch — the pending save is
            //     flushed synchronously before the session pointer clears, so
            //     no later schedule or reload can lose it.
            // A non-solving → non-solving change schedules nothing: a
            // non-solving doSave is a guarded no-op, so scheduling it has
            // exactly one observable effect — clobbering a still-pending
            // solving snapshot.
            if (player.phase === 'solving') {
              scheduler.schedulePlayerSave(player);
              if (previousPlayer.phase !== 'solving') {
                scheduler.schedulePlayerSessionSave(player.puzzle);
              }
            } else if (previousPlayer.phase === 'solving') {
              // Exit transition: land the last solving snapshot on disk
              // before the session pointer goes — order matters.
              scheduler.flushPlayerSave();
              scheduler.clearPlayerSession();
            }
          }
          if (state.settings !== previousSettings) {
            // Settings changes are rare and the user expects the choice to
            // survive a reflex reload, so the write is synchronous at this
            // comparison site, NOT through the debounced scheduler — a
            // debounce window is a correctness gap for no benefit (§8). A
            // failed write is warn-only: a lost theme preference is a
            // cosmetic loss, not the data-loss class the save-failure
            // banners exist for — no flag, no intent.
            const err = ports.storage.saveAppSettings(serializeAppSettings(state.settings));
            if (err !== null) {
              console.warn('appStore: app-settings persistence write failed', err);
            }
            // Fires regardless of write success: the in-session theme applies
            // even when persistence fails. Read-only observation, the
            // onRouteChange contract — it must not dispatch back.
            options?.onSettingsChange?.(state.settings);
          }
          // Compare by route value, not state identity: a navigate that lands
          // on the current route still spreads a fresh state object. The
          // callback is a read-only observation; it must not dispatch back.
          const onRouteChange = options?.onRouteChange;
          if (onRouteChange !== undefined && state.route !== previousRoute) {
            onRouteChange(state.route);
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
