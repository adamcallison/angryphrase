import type { AppState } from '../../app/state/state';
import type { SettingsState } from '../../app/state/settings';
import type { StoragePort } from '../../domain/ports/ports';
import type { PersistenceScheduler } from './persistenceScheduler';
import { serializeAppSettings } from './persistenceCodec';

/**
 * A post-dispatch slice-comparison policy: it observes the pre-intent
 * snapshot (`before`) against the post-fold state (`after`) and performs
 * whatever persistence or notification the comparison demands. It observes
 * — it never returns adjusted state; the dispatch loop owns the state
 * transition and the modal-clear transform.
 */
export type DispatchPolicy = (before: AppState, after: AppState) => void;

export function createBuilderAutosavePolicy(scheduler: PersistenceScheduler): DispatchPolicy {
  return (before, after) => {
    // Autosave: schedule before processing leftover external events so that
    // a clear-builder-storage / clear-player-storage event cancels the
    // pending save deterministically (architecture.md §8).
    if (after.builder !== before.builder) {
      scheduler.scheduleBuilderSave(after.builder);
    }
  };
}

export function createPlayerPersistencePolicy(scheduler: PersistenceScheduler): DispatchPolicy {
  return (before, after) => {
    if (after.player !== before.player) {
      const player = after.player;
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
        if (before.player.phase !== 'solving') {
          scheduler.schedulePlayerSessionSave(player.puzzle);
        }
      } else if (before.player.phase === 'solving') {
        // Exit transition: land the last solving snapshot on disk
        // before the session pointer goes — order matters.
        scheduler.flushPlayerSave();
        scheduler.clearPlayerSession();
      }
    }
  };
}

export function createSettingsSyncPolicy(
  storage: StoragePort,
  onSettingsChange: ((settings: SettingsState) => void) | undefined,
): DispatchPolicy {
  return (before, after) => {
    if (after.settings !== before.settings) {
      // Settings changes are rare and the user expects the choice to
      // survive a reflex reload, so the write is synchronous at this
      // comparison site, NOT through the debounced scheduler — a
      // debounce window is a correctness gap for no benefit (§8). A
      // failed write is warn-only: a lost theme preference is a
      // cosmetic loss, not the data-loss class the save-failure
      // banners exist for — no flag, no intent.
      const err = storage.saveAppSettings(serializeAppSettings(after.settings));
      if (err !== null) {
        console.warn('appStore: app-settings persistence write failed', err);
      }
      // Fires regardless of write success: the in-session theme applies
      // even when persistence fails. Read-only observation, the
      // onRouteChange contract — it must not dispatch back.
      onSettingsChange?.(after.settings);
    }
  };
}

export function createRouteChangePolicy(
  onRouteChange: ((route: AppState['route']) => void) | undefined,
): DispatchPolicy {
  return (before, after) => {
    // Compare by route value, not state identity: a navigate that lands
    // on the current route still spreads a fresh state object. The
    // callback is a read-only observation; it must not dispatch back.
    if (onRouteChange !== undefined && after.route !== before.route) {
      onRouteChange(after.route);
    }
  };
}
