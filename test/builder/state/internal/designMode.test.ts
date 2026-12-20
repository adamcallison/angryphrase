import { describe, it, expect } from 'vitest';
import { handleChangeGridSize, handleConfirmSwitchToDesign, handleRequestSwitchToDesign, handleSetSymmetries, handleToggleDesignCell } from '../../../../src/builder/state/internal/designMode';
import type { SymmetryKind } from '../../../../src/domain/grid/Symmetry';
import { BuilderState } from '../../../../src/builder/state/state';
import { Puzzle } from '../../../../src/domain/puzzle/Puzzle';
import { PuzzleKey } from '../../../../src/domain/puzzle/PuzzleKey';
import { GridSize } from '../../../../src/domain/grid/GridSize';
import { Row } from '../../../../src/domain/grid/Row';
import { Col } from '../../../../src/domain/grid/Col';
import { Grid } from '../../../../src/domain/grid/Grid';
import { Cell } from '../../../../src/domain/grid/Cell';
import { CellMarker } from '../../../../src/domain/grid/CellMarker';
import { WordDerivation } from '../../../../src/domain/word/WordDerivation';
import { Numbering } from '../../../../src/domain/word/Numbering';
import { Letter } from '../../../../src/domain/letter/Letter';
import { WordKey } from '../../../../src/domain/word/WordKey';
import { WordNumber } from '../../../../src/domain/word/WordNumber';
import { WordLength } from '../../../../src/domain/word/WordLength';
import type { Word } from '../../../../src/domain/word/Word';
import { SeededRng } from '../../../fakes/SeededRng';
import { brand } from '../../../../src/domain/brand';
import { whiteGrid } from '../../../helpers/whiteGrid';

const rng = new SeededRng(42);

function cell(g: Grid, r: number, c: number) {
  return Grid.tryCoord(g, r, c)!;
}

function blankState() {
  return BuilderState.blank(GridSize.DEFAULT, PuzzleKey.generate(new SeededRng(1)));
}

function key(row: number, col: number, direction: 'across' | 'down') {
  return { startRow: Row.of(row), startCol: Col.of(col), direction };
}

function word(
  row: number,
  col: number,
  direction: 'across' | 'down',
  number: number,
  length: number,
  clue: string,
  nextWord: ReturnType<typeof key> | null = null,
): Word {
  return {
    key: key(row, col, direction),
    number: WordNumber.of(number),
    length: WordLength.of(length),
    clue,
    nextWord,
  };
}

function gridWithBlacks(grid: Grid, cells: [number, number][]): Grid {
  let g = grid;
  for (const [row, col] of cells) {
    g = Grid.setCell(g, Row.of(row), Col.of(col), Cell.black());
  }
  return g;
}

function designState(
  size: GridSize,
  blackCells: [number, number][],
  words: Word[] = [],
  symmetries: SymmetryKind[] = [],
) {
  const grid = gridWithBlacks(whiteGrid(size), blackCells);
  const puzzle = Puzzle.withWords(
    Puzzle.withGrid(Puzzle.blank(size, PuzzleKey.generate(new SeededRng(2))), grid),
    words,
  );
  return {
    puzzle,
    displacedClues: [],
    mode: 'design' as const,
    symmetries,
    subMode: { kind: 'none' as const },
    cursor: null,
    typingFocusSeq: 0,
  };
}

function withRightFlag(grid: Grid, row: number, col: number, flag: 'space' | 'hyphen' | 'none'): Grid {
  const marker = Grid.cellAt(grid, Row.of(row), Col.of(col)).marker;
  const separator = flag === 'none' ? 'none' : flag;
  const nextMarker = CellMarker.write(marker, 'right', separator);
  return Grid.setCell(grid, Row.of(row), Col.of(col), Cell.setMarker(Grid.cellAt(grid, Row.of(row), Col.of(col)), nextMarker));
}

describe('toggle-design-cell', () => {
  it('white cell becomes black', () => {
    // Explicit white canvas: the fresh-state minter is all-black.
    const grid = whiteGrid(GridSize.DEFAULT);
    const state = { ...blankState(), puzzle: Puzzle.withGrid(blankState().puzzle, grid) };

    const result = handleToggleDesignCell(state, { target: 'builder', kind: 'toggle-design-cell', cell: cell(state.puzzle.grid, 0, 0) }, rng);

    expect(Grid.cellAt(result.state.puzzle.grid, Row.of(0), Col.of(0)).black).toBe(true);
  });

  it('black cell becomes white', () => {
    const grid = Grid.setCell(whiteGrid(GridSize.DEFAULT), Row.of(0), Col.of(0), Cell.black());
    const state = { ...blankState(), puzzle: Puzzle.withGrid(blankState().puzzle, grid) };

    const result = handleToggleDesignCell(state, { target: 'builder', kind: 'toggle-design-cell', cell: cell(state.puzzle.grid, 0, 0) }, rng);

    expect(Grid.cellAt(result.state.puzzle.grid, Row.of(0), Col.of(0)).black).toBe(false);
  });

  it('cursor is cleared', () => {
    const state = {
      ...blankState(),
      cursor: { row: Row.of(0), col: Col.of(0), direction: 'across' as const },
    };

    const result = handleToggleDesignCell(state, { target: 'builder', kind: 'toggle-design-cell', cell: cell(state.puzzle.grid, 0, 0) }, rng);

    expect(result.state.cursor).toBeNull();
  });

  it('triggers reconcile; puzzle.words reflect new grid geometry', () => {
    const state = designState(GridSize.of(3), [], [word(0, 0, 'across', 1, 2, '')]);
    // Force the grid to only have a length-2 across run at (0,0)-(0,1).
    const grid = gridWithBlacks(state.puzzle.grid, [
      [0, 2],
      [1, 0],
      [1, 1],
      [1, 2],
      [2, 0],
      [2, 1],
      [2, 2],
    ]);
    const before = { ...state, puzzle: Puzzle.withGrid(state.puzzle, grid) };
    const acrossKey = key(0, 0, 'across');

    const result = handleToggleDesignCell(before, { target: 'builder', kind: 'toggle-design-cell', cell: cell(before.puzzle.grid, 0, 1) }, rng);

    expect(result.state.puzzle.words.find((w) => WordKey.toCanonical(w.key) === WordKey.toCanonical(acrossKey))).toBeUndefined();
  });

  it('destroyed word with clue populates displacedClues', () => {
    const state = designState(GridSize.of(3), [], [word(0, 0, 'across', 1, 2, 'My clue')]);
    const grid = gridWithBlacks(state.puzzle.grid, [
      [0, 2],
      [1, 0],
      [1, 1],
      [1, 2],
      [2, 0],
      [2, 1],
      [2, 2],
    ]);
    const before = { ...state, puzzle: Puzzle.withGrid(state.puzzle, grid) };

    const result = handleToggleDesignCell(before, { target: 'builder', kind: 'toggle-design-cell', cell: cell(before.puzzle.grid, 0, 1) }, rng);

    expect(result.state.displacedClues).toHaveLength(1);
    expect(result.state.displacedClues[0]!.clue).toBe('My clue');
    expect(result.state.displacedClues[0]!.direction).toBe('across');
  });

  it('newly-appearing word has empty clue and no nextWord', () => {
    // (0,0) is white, (0,1) is black, (0,2) is black: no words initially.
    const state = designState(GridSize.of(3), [[0, 1], [0, 2]], []);

    const result = handleToggleDesignCell(state, { target: 'builder', kind: 'toggle-design-cell', cell: cell(state.puzzle.grid, 0, 1) }, rng);

    const acrossKey = key(0, 0, 'across');
    const newWord = result.state.puzzle.words.find((w) => WordKey.toCanonical(w.key) === WordKey.toCanonical(acrossKey));
    expect(newWord).toBeDefined();
    expect(newWord!.clue).toBe('');
    expect(newWord!.nextWord).toBeNull();
  });

  it('forwards events from reconcileWords', () => {
    // Length-4 across word at (0,0)-(0,3); (0,4) is black to cap the run.
    const state = designState(GridSize.of(5), [[0, 4]], [word(0, 0, 'across', 1, 4, 'A clue')]);

    const result = handleToggleDesignCell(state, { target: 'builder', kind: 'toggle-design-cell', cell: cell(state.puzzle.grid, 0, 3) }, rng);

    expect(result.events).toContainEqual({
      kind: 'toast',
      toastKind: 'info',
      reason: { code: 'word-reconciled', number: 1, direction: 'across', change: 'shortened' },
    });
  });

  it('no-op when state.mode is fill', () => {
    const state = { ...blankState(), mode: 'fill' as const };

    const result = handleToggleDesignCell(state, { target: 'builder', kind: 'toggle-design-cell', cell: cell(state.puzzle.grid, 0, 0) }, rng);

    expect(result.state).toEqual(state);
    expect(result.events).toEqual([]);
  });

  it('throws RangeError when an out-of-grid CellCoord reaches the handler (mint bypass or changed grid)', () => {
    const state = blankState();
    const outOfGrid = brand<'CellCoord', { row: Row; col: Col }>({
      row: Row.of(Number(GridSize.DEFAULT)),
      col: Col.of(Number(GridSize.DEFAULT)),
    });

    expect(() => handleToggleDesignCell(
      state,
      { target: 'builder', kind: 'toggle-design-cell', cell: outOfGrid },
      rng,
    )).toThrow(RangeError);
  });

  it('toggled cell resets answerLetter and marker', () => {
    const letter = Letter.try('A')!;
    const marker = CellMarker.write(CellMarker.EMPTY, 'right', 'space');
    const whiteCell = Cell.setMarker(Cell.setAnswerLetter(Cell.white(), letter), marker);
    const grid = Grid.setCell(whiteGrid(GridSize.DEFAULT), Row.of(0), Col.of(0), whiteCell);
    const state = { ...blankState(), puzzle: Puzzle.withGrid(blankState().puzzle, grid) };

    const afterBlack = handleToggleDesignCell(state, { target: 'builder', kind: 'toggle-design-cell', cell: cell(state.puzzle.grid, 0, 0) }, rng);
    const afterWhite = handleToggleDesignCell(
      afterBlack.state,
      { target: 'builder', kind: 'toggle-design-cell', cell: cell(afterBlack.state.puzzle.grid, 0, 0) },
      rng,
    );

    const finalCell = Grid.cellAt(afterWhite.state.puzzle.grid, Row.of(0), Col.of(0));
    expect(finalCell.black).toBe(false);
    expect(finalCell.answerLetter).toBeNull();
    expect(finalCell.marker).toEqual(CellMarker.EMPTY);
  });

  it('toggle-design-cell threads reconciled boundary markers into the puzzle grid', () => {
    const size = GridSize.of(7);
    const bKey = key(0, 5, 'across');
    const baseGrid = gridWithBlacks(whiteGrid(size), [
      [0, 3],
      [0, 4],
    ]);
    const markedGrid = withRightFlag(baseGrid, 0, 2, 'hyphen');
    const state = designState(size, [], [
      word(0, 0, 'across', 1, 3, 'A clue', bKey),
      word(0, 5, 'across', 2, 2, 'B clue', null),
    ]);
    const before = { ...state, puzzle: Puzzle.withGrid(state.puzzle, markedGrid) };

    const result = handleToggleDesignCell(before, { target: 'builder', kind: 'toggle-design-cell', cell: cell(before.puzzle.grid, 0, 2) }, rng);

    const reconciled = result.state.puzzle.grid;
    expect(Grid.cellAt(reconciled, Row.of(0), Col.of(2)).black).toBe(true);
    expect(Grid.cellAt(reconciled, Row.of(0), Col.of(1)).marker.right).toBe('space');
    expect(Grid.cellAt(reconciled, Row.of(0), Col.of(1)).marker.bottom).toBe('none');
  });

  it('empty active set degenerates to the single-cell toggle (parity)', () => {
    const size = GridSize.of(5);
    const state = designState(size, [], [], []);

    const afterBlack = handleToggleDesignCell(state, { target: 'builder', kind: 'toggle-design-cell', cell: cell(state.puzzle.grid, 0, 1) }, rng);
    expect(Grid.cellAt(afterBlack.state.puzzle.grid, Row.of(0), Col.of(1)).black).toBe(true);
    expect(Grid.cellAt(afterBlack.state.puzzle.grid, Row.of(0), Col.of(0)).black).toBe(false);
    expect(Grid.cellAt(afterBlack.state.puzzle.grid, Row.of(4), Col.of(4)).black).toBe(false);
    expect(afterBlack.events).toEqual([]);

    const afterWhite = handleToggleDesignCell(afterBlack.state, { target: 'builder', kind: 'toggle-design-cell', cell: cell(afterBlack.state.puzzle.grid, 0, 1) }, rng);
    expect(afterWhite.state.puzzle.grid).toEqual(state.puzzle.grid);
    expect(afterWhite.events).toEqual([]);
  });

  it("rot-180 click sets the partner cell to the clicked cell's new filledness (black→white)", () => {
    const size = GridSize.of(5);
    const state = designState(size, [[0, 0], [4, 4]], [], ['rot-180']);

    const result = handleToggleDesignCell(state, { target: 'builder', kind: 'toggle-design-cell', cell: cell(state.puzzle.grid, 0, 0) }, rng);

    expect(Grid.cellAt(result.state.puzzle.grid, Row.of(0), Col.of(0)).black).toBe(false);
    expect(Grid.cellAt(result.state.puzzle.grid, Row.of(4), Col.of(4)).black).toBe(false);
  });

  it("rot-180 click sets the partner cell to the clicked cell's new filledness (white→black)", () => {
    const size = GridSize.of(5);
    const state = designState(size, [], [], ['rot-180']);

    const result = handleToggleDesignCell(state, { target: 'builder', kind: 'toggle-design-cell', cell: cell(state.puzzle.grid, 0, 0) }, rng);

    expect(Grid.cellAt(result.state.puzzle.grid, Row.of(0), Col.of(0)).black).toBe(true);
    expect(Grid.cellAt(result.state.puzzle.grid, Row.of(4), Col.of(4)).black).toBe(true);
  });

  it('an orbit cell already in the target state is untouched (letter and marker survive)', () => {
    const size = GridSize.of(5);
    const letter = Letter.try('Q')!;
    const marker = CellMarker.write(CellMarker.EMPTY, 'right', 'hyphen');
    const partnerCell = Cell.setMarker(Cell.setAnswerLetter(Cell.white(), letter), marker);
    const base = designState(size, [[0, 0]], [], ['rot-180']);
    const grid = Grid.setCell(base.puzzle.grid, Row.of(4), Col.of(4), partnerCell);
    const state = { ...base, puzzle: Puzzle.withGrid(base.puzzle, grid) };

    const result = handleToggleDesignCell(state, { target: 'builder', kind: 'toggle-design-cell', cell: cell(state.puzzle.grid, 0, 0) }, rng);

    expect(Grid.cellAt(result.state.puzzle.grid, Row.of(0), Col.of(0)).black).toBe(false);
    const survived = Grid.cellAt(result.state.puzzle.grid, Row.of(4), Col.of(4));
    expect(survived.black).toBe(false);
    expect(survived.answerLetter).toBe(letter);
    expect(survived.marker.right).toBe('hyphen');
    expect(survived).toBe(partnerCell);
    expect(result.state.puzzle.grid[4]).toBe(state.puzzle.grid[4]);
  });

  it("a changed orbit cell's content is erased (parity with single-cell semantics)", () => {
    const size = GridSize.of(5);
    const letter = Letter.try('Q')!;
    const marker = CellMarker.write(CellMarker.EMPTY, 'right', 'hyphen');
    const partnerCell = Cell.setMarker(Cell.setAnswerLetter(Cell.white(), letter), marker);
    const base = designState(size, [], [], ['rot-180']);
    const grid = Grid.setCell(base.puzzle.grid, Row.of(4), Col.of(4), partnerCell);
    const state = { ...base, puzzle: Puzzle.withGrid(base.puzzle, grid) };

    const result = handleToggleDesignCell(state, { target: 'builder', kind: 'toggle-design-cell', cell: cell(state.puzzle.grid, 0, 0) }, rng);

    expect(Grid.cellAt(result.state.puzzle.grid, Row.of(0), Col.of(0))).toEqual(Cell.black());
    expect(Grid.cellAt(result.state.puzzle.grid, Row.of(4), Col.of(4))).toEqual(Cell.black());
  });

  it('rot-90 click produces the 4-cell orbit', () => {
    const size = GridSize.of(5);
    const state = designState(size, [], [], ['rot-90']);

    const result = handleToggleDesignCell(state, { target: 'builder', kind: 'toggle-design-cell', cell: cell(state.puzzle.grid, 0, 1) }, rng);

    for (const [r, c] of [[0, 1], [3, 0], [4, 3], [1, 4]] as [number, number][]) {
      expect(Grid.cellAt(result.state.puzzle.grid, Row.of(r), Col.of(c)).black).toBe(true);
    }
    expect(Grid.cellAt(result.state.puzzle.grid, Row.of(0), Col.of(0)).black).toBe(false);
  });

  it('reconciliation events are emitted exactly once for a multi-cell orbit that destroys a word', () => {
    // Row 3 (the middle row) is the only white run: a length-7 across word.
    // The rot-180 orbit of (3,4) is {(3,4),(3,2)} — two cells of that word.
    const size = GridSize.of(7);
    const blackCells: [number, number][] = [];
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        if (r !== 3) blackCells.push([r, c]);
      }
    }
    const state = designState(size, blackCells, [word(3, 0, 'across', 1, 7, 'A clue')], ['rot-180']);

    const result = handleToggleDesignCell(state, { target: 'builder', kind: 'toggle-design-cell', cell: cell(state.puzzle.grid, 3, 4) }, rng);

    expect(Grid.cellAt(result.state.puzzle.grid, Row.of(3), Col.of(2)).black).toBe(true);
    expect(Grid.cellAt(result.state.puzzle.grid, Row.of(3), Col.of(4)).black).toBe(true);
    expect(result.events).toHaveLength(1);
    expect(result.events[0]).toEqual({
      kind: 'toast',
      toastKind: 'info',
      reason: { code: 'word-reconciled', number: 1, direction: 'across', change: 'shortened' },
    });
  });

  it('one intent → one state: the multi-cell write is a single dispatch (no per-cell intents)', () => {
    // Same orbit shape as the previous case: a per-cell facade loop would run
    // reconcile once per orbit cell and emit the shortened toast twice (once
    // per intermediate grid); one dispatch emits it exactly once.
    const size = GridSize.of(7);
    const blackCells: [number, number][] = [];
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        if (r !== 3) blackCells.push([r, c]);
      }
    }
    const state = designState(size, blackCells, [word(3, 0, 'across', 1, 7, 'A clue')], ['rot-180']);

    const result = handleToggleDesignCell(state, { target: 'builder', kind: 'toggle-design-cell', cell: cell(state.puzzle.grid, 3, 4) }, rng);

    expect(result.events.filter((e) => e.kind === 'toast')).toHaveLength(1);
    expect(result.state.symmetries).toEqual(['rot-180']);
    expect(result.state.displacedClues).toEqual([]);
  });
});

describe('set-symmetries', () => {
  it('set-symmetries writes the set in design mode on an all-black grid', () => {
    const state = blankState();

    const result = handleSetSymmetries(state, {
      target: 'builder',
      kind: 'set-symmetries',
      symmetries: ['rot-180'],
    });

    expect(result.state.symmetries).toEqual(['rot-180']);
    expect(result.state).not.toBe(state);
    expect(result.events).toEqual([]);
  });

  it('set-symmetries is a no-op in fill mode', () => {
    const state = { ...blankState(), mode: 'fill' as const };

    const result = handleSetSymmetries(state, {
      target: 'builder',
      kind: 'set-symmetries',
      symmetries: ['rot-180'],
    });

    expect(result.state).toEqual(state);
    expect(result.events).toEqual([]);
  });

  it('set-symmetries is a no-op when any cell is white', () => {
    const preSelected: SymmetryKind[] = ['rot-180'];
    const base = blankState();
    const state = {
      ...base,
      symmetries: preSelected,
      puzzle: Puzzle.withGrid(base.puzzle, whiteGrid(GridSize.DEFAULT)),
    };

    const result = handleSetSymmetries(state, {
      target: 'builder',
      kind: 'set-symmetries',
      symmetries: [],
    });

    expect(result.state).toEqual(state);
    expect(result.events).toEqual([]);
  });

  it('set-symmetries leaves cursor and subMode untouched on success', () => {
    const state = {
      ...blankState(),
      subMode: { kind: 'join' as const, source: key(0, 0, 'across') },
      cursor: { row: Row.of(2), col: Col.of(3), direction: 'down' as const },
    };

    const result = handleSetSymmetries(state, {
      target: 'builder',
      kind: 'set-symmetries',
      symmetries: ['mirror-horizontal', 'rot-90'],
    });

    expect(result.state.symmetries).toEqual(['mirror-horizontal', 'rot-90']);
    expect(result.state.subMode).toEqual(state.subMode);
    expect(result.state.cursor).toEqual(state.cursor);
  });
});

describe('change-grid-size', () => {
  it('replaces blank grid with new size', () => {
    const key = PuzzleKey.generate(new SeededRng(1));
    const state = BuilderState.blank(GridSize.of(15), key);

    const result = handleChangeGridSize(state, { target: 'builder', kind: 'change-grid-size', size: GridSize.of(20) });

    expect(Number(result.state.puzzle.grid.length)).toBe(20);
    expect(Number(result.state.puzzle.grid[0]!.length)).toBe(20);
    expect(result.state.puzzle.gridSize).toBe(GridSize.of(20));
    expect(Number(result.state.puzzle.gridSize)).toBe(result.state.puzzle.grid.length);
    expect(result.events).toEqual([]);
  });

  it('when blank, all new cells are black and empty', () => {
    const state = BuilderState.blank(GridSize.of(15), PuzzleKey.generate(new SeededRng(1)));

    const result = handleChangeGridSize(state, { target: 'builder', kind: 'change-grid-size', size: GridSize.of(20) });

    expect(Grid.cellAt(result.state.puzzle.grid, Row.of(5), Col.of(5))).toEqual(Cell.black());
  });

  it('clears cursor and resets subMode to none', () => {
    const state = {
      ...blankState(),
      subMode: {
        kind: 'join' as const,
        source: { startRow: Row.of(0), startCol: Col.of(0), direction: 'across' as const },
      },
      cursor: { row: Row.of(2), col: Col.of(3), direction: 'across' as const },
    };

    const result = handleChangeGridSize(state, { target: 'builder', kind: 'change-grid-size', size: GridSize.of(20) });

    expect(result.state.cursor).toBeNull();
    expect(result.state.subMode).toEqual({ kind: 'none' });
  });

  it('no-op when not blank (answerLetter present)', () => {
    const base = blankState();
    const grid = Grid.setCell(
      base.puzzle.grid,
      Row.of(0),
      Col.of(0),
      Cell.setAnswerLetter(Cell.white(), Letter.try('A')!),
    );
    const state = { ...base, puzzle: Puzzle.withGrid(base.puzzle, grid) };

    const result = handleChangeGridSize(state, { target: 'builder', kind: 'change-grid-size', size: GridSize.of(20) });

    expect(result.state).toEqual(state);
    expect(result.events).toEqual([]);
  });

  it('no-op when not blank (non-empty clue)', () => {
    const base = blankState();
    const state = {
      ...base,
      puzzle: Puzzle.withWords(base.puzzle, [word(0, 0, 'across', 1, 2, 'a')]),
    };

    const result = handleChangeGridSize(state, { target: 'builder', kind: 'change-grid-size', size: GridSize.of(20) });

    expect(result.state).toEqual(state);
    expect(result.events).toEqual([]);
  });

  it('no-op when not in design mode', () => {
    const state = { ...blankState(), mode: 'fill' as const };

    const result = handleChangeGridSize(state, { target: 'builder', kind: 'change-grid-size', size: GridSize.of(20) });

    expect(result.state).toEqual(state);
    expect(result.events).toEqual([]);
  });

  it('preserves puzzle.key', () => {
    const key = PuzzleKey.generate(new SeededRng(1));
    const state = BuilderState.blank(GridSize.of(15), key);

    const result = handleChangeGridSize(state, { target: 'builder', kind: 'change-grid-size', size: GridSize.of(20) });

    expect(result.state.puzzle.key).toBe(key);
  });

  it('re-derives words for the new grid size so words correspond to maximal white runs in the new grid', () => {
    const state = BuilderState.blank(GridSize.of(15), PuzzleKey.generate(new SeededRng(1)));
    const result = handleChangeGridSize(state, { target: 'builder', kind: 'change-grid-size', size: GridSize.of(10) });
    const expected = Numbering.assign(result.state.puzzle.grid, WordDerivation.derive(result.state.puzzle.grid));
    expect(result.state.puzzle.words).toStrictEqual(expected);
    for (const w of result.state.puzzle.words) {
      expect(Number(w.key.startRow)).toBeLessThan(10);
      expect(Number(w.key.startCol)).toBeLessThan(10);
    }
  });
});

describe('request-switch-to-design', () => {
  it('when blank, switches mode to design and clears subMode/cursor', () => {
    const state = {
      ...blankState(),
      mode: 'fill' as const,
      subMode: { kind: 'join' as const, source: key(0, 0, 'across') },
      cursor: { row: Row.of(0), col: Col.of(0), direction: 'across' as const },
    };

    const result = handleRequestSwitchToDesign(state);

    expect(result.state.mode).toBe('design');
    expect(result.state.subMode).toEqual({ kind: 'none' });
    expect(result.state.cursor).toBeNull();
  });

  it('when blank, emits no events', () => {
    const state = { ...blankState(), mode: 'fill' as const };

    const result = handleRequestSwitchToDesign(state);

    expect(result.events).toEqual([]);
  });

  it('when not blank (answerLetter set), returns state unchanged and emits modal-request', () => {
    const base = blankState();
    const grid = Grid.setCell(
      base.puzzle.grid,
      Row.of(0),
      Col.of(0),
      Cell.setAnswerLetter(Cell.white(), Letter.try('A')!),
    );
    const state = { ...base, mode: 'fill' as const, puzzle: Puzzle.withGrid(base.puzzle, grid) };

    const result = handleRequestSwitchToDesign(state);

    expect(result.state).toEqual(state);
    expect(result.events).toEqual([
      {
        kind: 'modal-request',
        modal: { kind: 'confirm-design-switch' },
        confirmIntent: { target: 'builder', kind: 'confirm-switch-to-design' },
      },
    ]);
  });

  it('modal-request has correct shape (kind, modal.kind === confirm-design-switch, confirmIntent.kind confirm-switch-to-design)', () => {
    const base = blankState();
    const grid = Grid.setCell(
      base.puzzle.grid,
      Row.of(0),
      Col.of(0),
      Cell.setAnswerLetter(Cell.white(), Letter.try('A')!),
    );
    const state = { ...base, puzzle: Puzzle.withGrid(base.puzzle, grid) };

    const result = handleRequestSwitchToDesign(state);

    expect(result.events).toHaveLength(1);
    const event = result.events[0]!;
    expect(event.kind).toBe('modal-request');
    if (event.kind !== 'modal-request') {
      throw new Error('expected modal-request event');
    }
    expect(event.modal).toEqual({ kind: 'confirm-design-switch' });
    expect(event.confirmIntent).toEqual({ target: 'builder', kind: 'confirm-switch-to-design' });
  });

  it('when not blank (non-empty clue), emits modal-request', () => {
    const base = blankState();
    const state = {
      ...base,
      mode: 'fill' as const,
      puzzle: Puzzle.withWords(base.puzzle, [word(0, 0, 'across', 1, 2, 'a clue')]),
    };

    const result = handleRequestSwitchToDesign(state);

    expect(result.state).toEqual(state);
    expect(result.events).toEqual([
      {
        kind: 'modal-request',
        modal: { kind: 'confirm-design-switch' },
        confirmIntent: { target: 'builder', kind: 'confirm-switch-to-design' },
      },
    ]);
  });
});

describe('confirm-switch-to-design', () => {
  it('unconditionally sets mode design and clears subMode/cursor', () => {
    const state = {
      ...blankState(),
      mode: 'fill' as const,
      subMode: { kind: 'join' as const, source: key(0, 0, 'across') },
      cursor: { row: Row.of(0), col: Col.of(0), direction: 'across' as const },
    };

    const result = handleConfirmSwitchToDesign(state);

    expect(result.state.mode).toBe('design');
    expect(result.state.subMode).toEqual({ kind: 'none' });
    expect(result.state.cursor).toBeNull();
  });

  it('no guard fires even when state is non-blank', () => {
    const base = blankState();
    const grid = Grid.setCell(
      base.puzzle.grid,
      Row.of(0),
      Col.of(0),
      Cell.setAnswerLetter(Cell.white(), Letter.try('A')!),
    );
    const state = { ...base, mode: 'fill' as const, puzzle: Puzzle.withGrid(base.puzzle, grid) };

    const result = handleConfirmSwitchToDesign(state);

    expect(result.state.mode).toBe('design');
    expect(result.state.subMode).toEqual({ kind: 'none' });
    expect(result.state.cursor).toBeNull();
    expect(result.events).toEqual([]);
  });

  it('emits no events', () => {
    const state = { ...blankState(), mode: 'fill' as const };

    const result = handleConfirmSwitchToDesign(state);

    expect(result.events).toEqual([]);
  });
});
