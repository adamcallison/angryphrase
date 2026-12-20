import { BuilderState } from '../state';
import type { BuilderIntentOf } from '../intents';
import type { ReducerResult } from '../../../domain/notifications/Event';
import type { Rng } from '../../../domain/rng/Rng';
import { Result, confirmEvent } from '../../../domain/notifications/Event';
import { Grid } from '../../../domain/grid/Grid';
import { Cell } from '../../../domain/grid/Cell';
import { Symmetry } from '../../../domain/grid/Symmetry';
import { Puzzle } from '../../../domain/puzzle/Puzzle';
import { WordDerivation } from '../../../domain/word/WordDerivation';
import { Numbering } from '../../../domain/word/Numbering';
import { reconcileWords } from './reconcileWords';

export function handleToggleDesignCell(
  state: BuilderState,
  intent: BuilderIntentOf<'toggle-design-cell'>,
  rng: Rng,
): ReducerResult<BuilderState> {

  if (state.mode !== 'design') {
    return Result.ok(state);
  }

  // Mirror-the-change, not per-cell toggle: every cell in the clicked cell's
  // symmetry orbit takes the clicked cell's new filledness (per-cell toggling
  // would break the invariant instead of restoring it). Orbit cells already
  // in the target state keep their object — their content is user data, and
  // untouched rows keep their reference in Grid.updateCells' structural
  // sharing. Cells that do change get the fresh Cell, content erased, the
  // same semantics as the single-cell toggle. The clicked cell always
  // differs, so the update list is never empty.
  const currentCell = Grid.cellAt(state.puzzle.grid, intent.cell.row, intent.cell.col);
  const targetBlack = !currentCell.black;
  const newCell = targetBlack ? Cell.black() : Cell.white();
  const orbit = Symmetry.closure(state.symmetries, state.puzzle.gridSize, [intent.cell]);
  const updates = orbit
    .filter((c) => Grid.cellAt(state.puzzle.grid, c.row, c.col).black !== targetBlack)
    .map((c) => ({ row: c.row, col: c.col, cell: newCell }));
  const newGrid = Grid.updateCells(state.puzzle.grid, updates);

  const newDerived = WordDerivation.derive(newGrid);
  const { grid: reconciledGrid, words, displacedClues, events } = reconcileWords(
    newGrid,
    state.puzzle.words,
    newDerived,
    state.displacedClues,
    rng,
  );

  const newPuzzle = Puzzle.withWords(Puzzle.withGrid(state.puzzle, reconciledGrid), words);

  return Result.withEvents(
    {
      ...state,
      puzzle: newPuzzle,
      displacedClues,
      cursor: null,
    },
    events,
  );
}

export function handleChangeGridSize(
  state: BuilderState,
  intent: BuilderIntentOf<'change-grid-size'>,
): ReducerResult<BuilderState> {

  if (state.mode !== 'design') {
    return Result.ok(state);
  }
  if (!BuilderState.isBlank(state)) {
    return Result.ok(state);
  }

  const newGrid = Grid.black(intent.size);
  const newWords = Numbering.assign(newGrid, WordDerivation.derive(newGrid));
  const newPuzzle = Puzzle.withWords(Puzzle.withGrid(state.puzzle, newGrid), newWords);

  return Result.ok({
    ...state,
    puzzle: newPuzzle,
    subMode: { kind: 'none' },
    cursor: null,
  });
}

// The D1 all-black guard is deliberately stricter than the resize handler's
// isBlank: by human decision, symmetry selection is only meaningful before
// any cell has been whitened.
export function handleSetSymmetries(
  state: BuilderState,
  intent: BuilderIntentOf<'set-symmetries'>,
): ReducerResult<BuilderState> {

  if (state.mode !== 'design') {
    return Result.ok(state);
  }
  if (!Grid.isAllBlack(state.puzzle.grid)) {
    return Result.ok(state);
  }

  return Result.ok({ ...state, symmetries: intent.symmetries });
}

export function handleRequestSwitchToDesign(
  state: BuilderState,
): ReducerResult<BuilderState> {

  if (BuilderState.isBlank(state)) {
    return Result.ok({
      ...state,
      mode: 'design',
      subMode: { kind: 'none' },
      cursor: null,
    });
  }

  return Result.withEvents(state, [
    confirmEvent('confirm-design-switch', { target: 'builder', kind: 'confirm-switch-to-design' }),
  ]);
}

export function handleConfirmSwitchToDesign(
  state: BuilderState,
): ReducerResult<BuilderState> {

  return Result.ok({
    ...state,
    mode: 'design',
    subMode: { kind: 'none' },
    cursor: null,
  });
}
