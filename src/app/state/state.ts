import { BuilderState } from '../../builder/state/state';
import { PlayerState } from '../../player/state/state';
import type { GridSize } from '../../domain/grid/GridSize';
import type { PuzzleKey } from '../../domain/puzzle/PuzzleKey';
import type { Toast } from '../../domain/notifications/Toast';
import type { ModalRequest } from '../../domain/notifications/Event';
import type { ConfirmableIntent } from '../../domain/notifications/Event';
import type { SettingsState } from './settings';
import { DEFAULT_SETTINGS } from './settings';

export type AppState = {
  route: 'landing' | 'build' | 'play';
  builder: BuilderState;
  player: PlayerState;
  toasts: Toast[];
  modal: ModalRequest | null;
  pendingConfirmIntent: ConfirmableIntent | null;
  builderSaveFailed: boolean;   // last attempted builder write failed; cleared by the next successful write (§8)
  playerSaveFailed: boolean;    // last attempted player write failed; cleared by the next successful write (§8)
  settings: SettingsState;      // { theme: ThemePreference } — the app-level settings slice (§8 app-settings blob)
  settingsOpen: boolean;        // the settings dialog's visibility (§5 Settings dialog as state)
};

export const AppState: {
  blank(size: GridSize, key: PuzzleKey): AppState;
} = {
  blank(size, key) {
    return {
      route: 'landing',
      builder: BuilderState.blank(size, key),
      player: PlayerState.importScreen(),
      toasts: [],
      modal: null,
      pendingConfirmIntent: null,
      builderSaveFailed: false,
      playerSaveFailed: false,
      settings: DEFAULT_SETTINGS,
      settingsOpen: false,
    };
  },
};
