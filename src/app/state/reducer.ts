import type { AppState } from './state';
import type { AnyIntent } from './intents';
import type { Rng } from '../../domain/rng/Rng';
import type { EpochMs } from '../../domain/time/EpochMs';
import type { ReducerResult } from '../../domain/notifications/Event';
import { reduceBuilder } from '../../builder/state/reducer';
import { reducePlayer } from '../../player/state/reducer';

export function reduceApp(
  state: AppState,
  intent: AnyIntent,
  deps: { rng: Rng; now: () => EpochMs },
): ReducerResult<AppState> {
  // App-level intents first (narrow by kind)
  switch (intent.kind) {
    case 'navigate':
      // A route intent abandons the settings dialog even when the route value
      // is unchanged (Back/Forward and manual hash edits dispatch navigate).
      return { state: { ...state, route: intent.route, settingsOpen: false }, events: [] };
    case 'cancel-modal':
      // modal clearing happens in the bindings layer's dispatch loop (see appStore.svelte.ts dispatch)
      return { state, events: [] };
    case 'dismiss-toast':
      return { state: { ...state, toasts: state.toasts.filter(t => t.id !== intent.id) }, events: [] };
    case 'open-settings': {
      // Never two dialogs: the confirm modal owns the screen while open (§5).
      if (state.modal !== null) {
        return { state, events: [] };
      }
      return { state: { ...state, settingsOpen: true }, events: [] };
    }
    case 'close-settings': {
      // The no-op guard keeps the common path from churning the state reference.
      if (!state.settingsOpen) {
        return { state, events: [] };
      }
      return { state: { ...state, settingsOpen: false }, events: [] };
    }
    case 'set-theme': {
      // The no-op guard keeps the common path (theme already matches) from
      // churning the settings slice reference — the store's slice comparison
      // and the settings write key on a NEW reference (§8).
      if (state.settings.theme === intent.theme) {
        return { state, events: [] };
      }
      return { state: { ...state, settings: { theme: intent.theme } }, events: [] };
    }
    case 'report-download-failure':
      return { state, events: [{ kind: 'toast' as const, toastKind: 'error' as const, reason: { code: 'download-failure' } }] };
    case 'report-builder-save-result': {
      // The store dispatches on every attempted write; the no-op guard keeps the
      // common path (flag already matches) from churning the state reference.
      const flag = !intent.ok;
      if (state.builderSaveFailed === flag) {
        return { state, events: [] };
      }
      return { state: { ...state, builderSaveFailed: flag }, events: [] };
    }
    case 'report-player-save-result': {
      const flag = !intent.ok;
      if (state.playerSaveFailed === flag) {
        return { state, events: [] };
      }
      return { state: { ...state, playerSaveFailed: flag }, events: [] };
    }
    case 'report-grid-size-failure':
      return { state, events: [{ kind: 'toast' as const, toastKind: 'error' as const, reason: { code: 'grid-size-invalid' } }] };
  }

  // Builder or Player intent: dispatch by target.
  switch (intent.target) {
    case 'builder': {
      const r = reduceBuilder(state.builder, intent, deps);
      return { state: { ...state, builder: r.state }, events: r.events };
    }
    case 'player': {
      const r = reducePlayer(state.player, intent, deps);
      return { state: { ...state, player: r.state }, events: r.events };
    }
  }

  throw new Error(`reduceApp: unknown intent target: ${JSON.stringify(intent)}`);
}
