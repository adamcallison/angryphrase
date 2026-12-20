import type { AppPorts, AppDeps } from './appStore.svelte';
import { AppState } from '../../app/state/state';
import { PlayerState } from '../../player/state/state';
import { parseBuilderSnapshot, parsePlayerSession } from './persistenceCodec';
import { GridSize } from '../../domain/grid/GridSize';
import { PuzzleKey } from '../../domain/puzzle/PuzzleKey';

export function createInitialAppState(ports: AppPorts, deps: AppDeps): AppState {
  const result = ports.storage.loadBuilder();
  const snapshot = result.kind === 'loaded' ? parseBuilderSnapshot(result.value) : null;

  // Corrupt or absent session state is silently discarded, the same recovery
  // idiom as the builder snapshot: discard, no toast.
  const session = ports.storage.loadPlayerSession();
  const puzzle = session.kind === 'loaded' ? parsePlayerSession(session.value) : null;
  const player = puzzle === null ? PlayerState.importScreen() : PlayerState.loaded(puzzle);

  if (snapshot === null) {
    return { ...AppState.blank(GridSize.DEFAULT, PuzzleKey.generate(deps.rng)), player };
  }
  return {
    route: 'landing',
    builder: {
      puzzle: snapshot.puzzle,
      displacedClues: snapshot.displacedClues,
      mode: snapshot.mode,
      symmetries: snapshot.symmetries,
      subMode: { kind: 'none' },
      cursor: null,
      typingFocusSeq: 0,
    },
    player,
    toasts: [],
    modal: null,
    pendingConfirmIntent: null,
    builderSaveFailed: false,
    playerSaveFailed: false,
  };
}
