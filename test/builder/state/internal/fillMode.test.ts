import { describe, it, expect } from 'vitest';
import {
  handleSelectCell,
  handleMoveCursor,
  handleTypeLetter,
  handleBackspace,
  handleSetMarker,
  handleEditClue,
  handleClickWord,
} from '../../../../src/builder/state/internal/fillMode';
import { BuilderState } from '../../../../src/builder/state/state';
import type { Cursor } from '../../../../src/domain/grid/Cursor';
import type { BuilderIntent } from '../../../../src/builder/state/intents';
import { GridSize } from '../../../../src/domain/grid/GridSize';
import { Row } from '../../../../src/domain/grid/Row';
import { Col } from '../../../../src/domain/grid/Col';
import { Grid } from '../../../../src/domain/grid/Grid';
import { Cell } from '../../../../src/domain/grid/Cell';
import { Puzzle } from '../../../../src/domain/puzzle/Puzzle';
import { PuzzleKey } from '../../../../src/domain/puzzle/PuzzleKey';
import { SeededRng } from '../../../fakes/SeededRng';
import type { Direction } from '../../../../src/domain/word/Direction';
import { Letter } from '../../../../src/domain/letter/Letter';
import { CellMarker } from '../../../../src/domain/grid/CellMarker';
import { WordKey } from '../../../../src/domain/word/WordKey';
import { WordDerivation } from '../../../../src/domain/word/WordDerivation';
import { Numbering } from '../../../../src/domain/word/Numbering';
import { DisplacedClue } from '../../../../src/domain/builder/DisplacedClue';
import { brand } from '../../../../src/domain/brand';
import { whiteGrid } from '../../../helpers/whiteGrid';

const rng = new SeededRng(1);

function cell(g: Grid, r: number, c: number) {
  return Grid.tryCoord(g, r, c)!;
}

function makeState(
  size: number,
  blackCells: [number, number][],
  cursor: { row: number; col: number; direction: Direction } | null = null,
  mode: 'design' | 'fill' = 'fill',
  letters: [number, number, string][] = [],
  markers: [number, number, CellMarker][] = [],
): BuilderState {
  const gridSize = GridSize.of(size);
  const base = BuilderState.blank(gridSize, PuzzleKey.generate(new SeededRng(1)));
  // Explicit white canvas: the fresh-state minter is all-black, but these
  // fixtures describe grids carved out of a white canvas.
  let grid = whiteGrid(gridSize);
  for (const [r, c] of blackCells) {
    grid = Grid.setCell(grid, Row.of(r), Col.of(c), Cell.black());
  }
  for (const [r, c, letter] of letters) {
    const l = Letter.try(letter);
    if (l === null) continue;
    const cell = Grid.cellAt(grid, Row.of(r), Col.of(c));
    if (cell.black) continue;
    grid = Grid.setCell(grid, Row.of(r), Col.of(c), Cell.setAnswerLetter(cell, l));
  }
  for (const [r, c, marker] of markers) {
    const cell = Grid.cellAt(grid, Row.of(r), Col.of(c));
    if (cell.black) continue;
    grid = Grid.setCell(grid, Row.of(r), Col.of(c), Cell.setMarker(cell, marker));
  }
  const builtCursor: Cursor = cursor
    ? {
        row: Row.of(cursor.row),
        col: Col.of(cursor.col),
        direction: cursor.direction,
      }
    : null;
    return {
      ...base,
      mode,
      cursor: builtCursor,
      puzzle: Puzzle.withGrid(base.puzzle, grid),
    };
  }

  function makeStateWithWords(
    size: number,
    blackCells: [number, number][],
    mode: 'design' | 'fill' = 'fill',
  ): BuilderState {
    const base = makeState(size, blackCells, null, mode);
    const derived = WordDerivation.derive(base.puzzle.grid);
    const words = Numbering.assign(base.puzzle.grid, derived);
    return {
      ...base,
      puzzle: Puzzle.withWords(base.puzzle, words),
    };
  }

  function withChain(state: BuilderState, headIndex: number, targetIndex: number): BuilderState {
    const words = state.puzzle.words;
    const targetKey = words[targetIndex]!.key;
    const newWords = words.map((w, i) => (i === headIndex ? { ...w, nextWord: targetKey } : w));
    return { ...state, puzzle: Puzzle.withWords(state.puzzle, newWords) };
  }

  describe('handleSelectCell', () => {
  it('select-cell: no-op in design mode', () => {
    const state = makeState(5, [], null, 'design');
    const intent: BuilderIntent = { target: 'builder', kind: 'select-cell', cell: cell(state.puzzle.grid, 2, 2) };

    const result = handleSelectCell(state, intent);

    expect(result.state).toBe(state);
    expect(result.events).toEqual([]);
  });

  it('select-cell: no-op on out-of-bounds coords', () => {
    const state = makeState(5, []);
    const intent: BuilderIntent = { target: 'builder', kind: 'select-cell', cell: brand<'CellCoord', { row: Row; col: Col }>({ row: Row.of(999), col: Col.of(0) }) };

    const result = handleSelectCell(state, intent);

    expect(result.state).toBe(state);
    expect(result.events).toEqual([]);
  });

  it('select-cell: no-op on black cell', () => {
    const state = makeState(5, [[0, 0]]);
    const intent: BuilderIntent = { target: 'builder', kind: 'select-cell', cell: cell(state.puzzle.grid, 0, 0) };

    const result = handleSelectCell(state, intent);

    expect(result.state).toBe(state);
    expect(result.events).toEqual([]);
  });

  it('select-cell: on selectable cell that is part of only an across word → direction across', () => {
    // 5x5 grid; black cells above and below (2,2) leave a horizontal-only run.
    const state = makeState(5, [
      [1, 2],
      [3, 2],
    ]);
    const intent: BuilderIntent = { target: 'builder', kind: 'select-cell', cell: cell(state.puzzle.grid, 2, 2) };

    const result = handleSelectCell(state, intent);

    expect(result.state.cursor).toEqual({
      row: Row.of(2),
      col: Col.of(2),
      direction: 'across',
    });
    expect(result.events).toEqual([]);
  });

  it('select-cell: on selectable cell that is part of only a down word → direction down', () => {
    // 5x5 grid; black cells to the left and right of (2,2) leave a vertical-only run.
    const state = makeState(5, [
      [2, 1],
      [2, 3],
    ]);
    const intent: BuilderIntent = { target: 'builder', kind: 'select-cell', cell: cell(state.puzzle.grid, 2, 2) };

    const result = handleSelectCell(state, intent);

    expect(result.state.cursor).toEqual({
      row: Row.of(2),
      col: Col.of(2),
      direction: 'down',
    });
    expect(result.events).toEqual([]);
  });

  it('select-cell: on selectable cell part of both → direction defaults across', () => {
    const state = makeState(5, []);
    const intent: BuilderIntent = { target: 'builder', kind: 'select-cell', cell: cell(state.puzzle.grid, 2, 2) };

    const result = handleSelectCell(state, intent);

    expect(result.state.cursor).toEqual({
      row: Row.of(2),
      col: Col.of(2),
      direction: 'across',
    });
    expect(result.events).toEqual([]);
  });

  it('select-cell: clicking already-selected cell that is in both words → toggles direction', () => {
    const state = makeState(5, [], { row: 2, col: 2, direction: 'across' });
    const intent: BuilderIntent = { target: 'builder', kind: 'select-cell', cell: cell(state.puzzle.grid, 2, 2) };

    const result = handleSelectCell(state, intent);

    expect(result.state.cursor).toEqual({
      row: Row.of(2),
      col: Col.of(2),
      direction: 'down',
    });
    expect(result.events).toEqual([]);
  });

  it('select-cell: clicking already-selected cell that is in only one word → cursor unchanged', () => {
    const state = makeState(
      5,
      [
        [1, 2],
        [3, 2],
      ],
      { row: 2, col: 2, direction: 'across' },
    );
    const intent: BuilderIntent = { target: 'builder', kind: 'select-cell', cell: cell(state.puzzle.grid, 2, 2) };

    const result = handleSelectCell(state, intent);

    expect(result.state).toBe(state);
    expect(result.state.cursor).toEqual({
      row: Row.of(2),
      col: Col.of(2),
      direction: 'across',
    });
    expect(result.events).toEqual([]);
  });

  it('fill-mode select-cell bumps typingFocusSeq (when the cursor moves)', () => {
    const state = {
      ...makeState(5, []),
      typingFocusSeq: 5,
    };
    const intent: BuilderIntent = { target: 'builder', kind: 'select-cell', cell: cell(state.puzzle.grid, 2, 2) };

    const result = handleSelectCell(state, intent);

    expect(result.state.typingFocusSeq).toBe(6);
    // A click that moves nothing mints nothing.
    const oneWordState = {
      ...makeState(5, [[1, 2], [3, 2]], { row: 2, col: 2, direction: 'across' }),
      typingFocusSeq: 5,
    };
    const sameCellIntent: BuilderIntent = { target: 'builder', kind: 'select-cell', cell: cell(oneWordState.puzzle.grid, 2, 2) };

    const noMove = handleSelectCell(oneWordState, sameCellIntent);

    expect(noMove.state).toBe(oneWordState);
    expect(noMove.state.typingFocusSeq).toBe(5);
  });

  it('select-cell: clicking a different already-selectable cell replaces cursor with new cell + computed direction', () => {
    const state = makeState(5, [], { row: 2, col: 2, direction: 'across' });
    const intent: BuilderIntent = { target: 'builder', kind: 'select-cell', cell: cell(state.puzzle.grid, 3, 3) };

    const result = handleSelectCell(state, intent);

    expect(result.state.cursor).toEqual({
      row: Row.of(3),
      col: Col.of(3),
      direction: 'across',
    });
    expect(result.events).toEqual([]);
  });
});

describe('handleMoveCursor', () => {
  it('move-cursor: no-op in design mode', () => {
    const state = makeState(5, [], { row: 2, col: 2, direction: 'across' }, 'design');
    const intent: BuilderIntent = { target: 'builder', kind: 'move-cursor', direction: 'down', sign: 1 };

    const result = handleMoveCursor(state, intent);

    expect(result.state).toBe(state);
    expect(result.events).toEqual([]);
  });

  it('move-cursor: no-op when cursor is null', () => {
    const state = makeState(5, []);
    const intent: BuilderIntent = { target: 'builder', kind: 'move-cursor', direction: 'across', sign: 1 };

    const result = handleMoveCursor(state, intent);

    expect(result.state).toBe(state);
    expect(result.events).toEqual([]);
  });

  it('move-cursor: target selectable → moves cursor to target and updates direction', () => {
    const state = makeState(5, [], { row: 2, col: 2, direction: 'down' });
    const intent: BuilderIntent = { target: 'builder', kind: 'move-cursor', direction: 'across', sign: 1 };

    const result = handleMoveCursor(state, intent);

    expect(result.state.cursor).toEqual({
      row: Row.of(2),
      col: Col.of(3),
      direction: 'across',
    });
    expect(result.events).toEqual([]);
  });

  it('move-cursor: target not selectable (next cell is black) → cursor stays, direction updates', () => {
    const state = makeState(5, [[2, 3]], { row: 2, col: 2, direction: 'down' });
    const intent: BuilderIntent = { target: 'builder', kind: 'move-cursor', direction: 'across', sign: 1 };

    const result = handleMoveCursor(state, intent);

    expect(result.state.cursor).toEqual({
      row: Row.of(2),
      col: Col.of(2),
      direction: 'across',
    });
    expect(result.events).toEqual([]);
  });

  it('move-cursor: target at grid boundary → cursor stays, direction updates', () => {
    const state = makeState(5, [], { row: 2, col: 4, direction: 'down' });
    const intent: BuilderIntent = { target: 'builder', kind: 'move-cursor', direction: 'across', sign: 1 };

    const result = handleMoveCursor(state, intent);

    expect(result.state.cursor).toEqual({
      row: Row.of(2),
      col: Col.of(4),
      direction: 'across',
    });
    expect(result.events).toEqual([]);
  });

  it('move-cursor with sign: -1 moves cursor backward along the across axis (column decrements)', () => {
    const state = makeState(5, [], { row: 2, col: 2, direction: 'down' });
    const intent: BuilderIntent = { target: 'builder', kind: 'move-cursor', direction: 'across', sign: -1 };

    const result = handleMoveCursor(state, intent);

    expect(result.state.cursor).toEqual({
      row: Row.of(2),
      col: Col.of(1),
      direction: 'across',
    });
    expect(result.events).toEqual([]);
  });

  it('move-cursor with sign: -1 along down axis (row decrements)', () => {
    const state = makeState(5, [], { row: 2, col: 2, direction: 'across' });
    const intent: BuilderIntent = { target: 'builder', kind: 'move-cursor', direction: 'down', sign: -1 };

    const result = handleMoveCursor(state, intent);

    expect(result.state.cursor).toEqual({
      row: Row.of(1),
      col: Col.of(2),
      direction: 'down',
    });
    expect(result.events).toEqual([]);
  });

  it('move-cursor with sign: -1 target not selectable (black cell behind) → cursor stays, direction updates', () => {
    const state = makeState(5, [[2, 1]], { row: 2, col: 2, direction: 'down' });
    const intent: BuilderIntent = { target: 'builder', kind: 'move-cursor', direction: 'across', sign: -1 };

    const result = handleMoveCursor(state, intent);

    expect(result.state.cursor).toEqual({
      row: Row.of(2),
      col: Col.of(2),
      direction: 'across',
    });
    expect(result.events).toEqual([]);
  });

  it('move-cursor with sign: -1 at grid boundary (column 0) → cursor stays, direction updates', () => {
    const state = makeState(5, [], { row: 2, col: 0, direction: 'down' });
    const intent: BuilderIntent = { target: 'builder', kind: 'move-cursor', direction: 'across', sign: -1 };

    const result = handleMoveCursor(state, intent);

    expect(result.state.cursor).toEqual({
      row: Row.of(2),
      col: Col.of(0),
      direction: 'across',
    });
    expect(result.events).toEqual([]);
  });
});

describe('handleTypeLetter', () => {
  it('type-letter: no-op in design mode', () => {
    const state = makeState(5, [], { row: 0, col: 0, direction: 'across' }, 'design');
    const intent: BuilderIntent = { target: 'builder', kind: 'type-letter', letter: Letter.try('A')! };

    const result = handleTypeLetter(state, intent);

    expect(result.state).toBe(state);
    expect(result.events).toEqual([]);
  });

  it('type-letter: no-op when cursor is null', () => {
    const state = makeState(5, []);
    const intent: BuilderIntent = { target: 'builder', kind: 'type-letter', letter: Letter.try('A')! };

    const result = handleTypeLetter(state, intent);

    expect(result.state).toBe(state);
    expect(result.events).toEqual([]);
  });

  it('type-letter: writes letter to selected cell answerLetter', () => {
    const state = makeState(5, [], { row: 0, col: 0, direction: 'across' });
    const intent: BuilderIntent = { target: 'builder', kind: 'type-letter', letter: Letter.try('A')! };

    const result = handleTypeLetter(state, intent);

    expect(Grid.cellAt(result.state.puzzle.grid, Row.of(0), Col.of(0)).answerLetter).toEqual(
      Letter.try('A'),
    );
    expect(result.state.cursor).toEqual({
      row: Row.of(0),
      col: Col.of(1),
      direction: 'across',
    });
    expect(result.events).toEqual([]);
  });

  it('type-letter: overwrites existing letter', () => {
    const state = makeState(5, [], { row: 0, col: 0, direction: 'across' }, 'fill', [
      [0, 0, 'B'],
    ]);
    const intent: BuilderIntent = { target: 'builder', kind: 'type-letter', letter: Letter.try('A')! };

    const result = handleTypeLetter(state, intent);

    expect(Grid.cellAt(result.state.puzzle.grid, Row.of(0), Col.of(0)).answerLetter).toEqual(
      Letter.try('A'),
    );
  });

  it('type-letter: advances cursor to next selectable cell in current direction', () => {
    const state = makeState(5, [], { row: 0, col: 0, direction: 'across' });
    const intent: BuilderIntent = { target: 'builder', kind: 'type-letter', letter: Letter.try('A')! };

    const result = handleTypeLetter(state, intent);

    expect(result.state.cursor).toEqual({
      row: Row.of(0),
      col: Col.of(1),
      direction: 'across',
    });
  });

  it('type-letter: stays on current cell when next cell is black', () => {
    const state = makeState(5, [[0, 1]], { row: 0, col: 0, direction: 'across' });
    const intent: BuilderIntent = { target: 'builder', kind: 'type-letter', letter: Letter.try('A')! };

    const result = handleTypeLetter(state, intent);

    expect(result.state.cursor).toEqual({
      row: Row.of(0),
      col: Col.of(0),
      direction: 'across',
    });
    expect(result.events).toEqual([]);
  });

  it('type-letter: stays on current cell when at grid boundary', () => {
    const state = makeState(5, [], { row: 0, col: 4, direction: 'across' });
    const intent: BuilderIntent = { target: 'builder', kind: 'type-letter', letter: Letter.try('A')! };

    const result = handleTypeLetter(state, intent);

    expect(result.state.cursor).toEqual({
      row: Row.of(0),
      col: Col.of(4),
      direction: 'across',
    });
    expect(result.events).toEqual([]);
  });

  it('type-letter: letter still written when cursor stays', () => {
    const state = makeState(5, [], { row: 0, col: 4, direction: 'across' });
    const intent: BuilderIntent = { target: 'builder', kind: 'type-letter', letter: Letter.try('A')! };

    const result = handleTypeLetter(state, intent);

    expect(Grid.cellAt(result.state.puzzle.grid, Row.of(0), Col.of(4)).answerLetter).toEqual(
      Letter.try('A'),
    );
  });

  it('type-letter: direction "down" advances +1 row', () => {
    const state = makeState(5, [], { row: 0, col: 0, direction: 'down' });
    const intent: BuilderIntent = { target: 'builder', kind: 'type-letter', letter: Letter.try('A')! };

    const result = handleTypeLetter(state, intent);

    expect(result.state.cursor).toEqual({
      row: Row.of(1),
      col: Col.of(0),
      direction: 'down',
    });
  });

  it('type-letter: no-op on black cursor cell (defensive)', () => {
    const state = makeState(5, [[0, 0]], { row: 0, col: 0, direction: 'across' });
    const intent: BuilderIntent = { target: 'builder', kind: 'type-letter', letter: Letter.try('A')! };

    const result = handleTypeLetter(state, intent);

    expect(result.state).toBe(state);
    expect(result.events).toEqual([]);
  });
});

describe('handleBackspace', () => {
  it('backspace: no-op in design mode', () => {
    const state = makeState(5, [], { row: 0, col: 0, direction: 'across' }, 'design', [
      [0, 0, 'A'],
    ]);
    const result = handleBackspace(state);

    expect(result.state).toBe(state);
    expect(result.events).toEqual([]);
  });

  it('backspace: no-op when cursor is null', () => {
    const state = makeState(5, [], null, 'fill', [[0, 0, 'A']]);
    const result = handleBackspace(state);

    expect(result.state).toBe(state);
    expect(result.events).toEqual([]);
  });

  it('backspace: deletes letter and keeps cursor when current cell has a letter', () => {
    const state = makeState(5, [], { row: 0, col: 0, direction: 'across' }, 'fill', [
      [0, 0, 'A'],
    ]);
    const result = handleBackspace(state);

    expect(Grid.cellAt(result.state.puzzle.grid, Row.of(0), Col.of(0)).answerLetter).toBeNull();
    expect(result.state.cursor).toEqual({
      row: Row.of(0),
      col: Col.of(0),
      direction: 'across',
    });
    expect(result.events).toEqual([]);
  });

  it('backspace: when current cell empty, retreats and deletes previous cell letter', () => {
    const state = makeState(5, [], { row: 0, col: 1, direction: 'across' }, 'fill', [
      [0, 0, 'A'],
    ]);
    const result = handleBackspace(state);

    expect(Grid.cellAt(result.state.puzzle.grid, Row.of(0), Col.of(0)).answerLetter).toBeNull();
    expect(result.state.cursor).toEqual({
      row: Row.of(0),
      col: Col.of(0),
      direction: 'across',
    });
    expect(result.events).toEqual([]);
  });

  it('backspace: when current cell empty and previous is at grid start, stays and nothing deleted', () => {
    const state = makeState(5, [], { row: 0, col: 0, direction: 'across' });
    const result = handleBackspace(state);

    expect(result.state).toBe(state);
    expect(result.events).toEqual([]);
  });

  it('backspace: when current cell empty and previous is black, stays and nothing deleted', () => {
    const state = makeState(5, [[0, 0]], { row: 0, col: 1, direction: 'across' });
    const result = handleBackspace(state);

    expect(result.state).toBe(state);
    expect(result.events).toEqual([]);
  });

  it('backspace: direction "down" retreats -1 row', () => {
    const state = makeState(5, [], { row: 1, col: 0, direction: 'down' }, 'fill', [
      [0, 0, 'A'],
    ]);
    const result = handleBackspace(state);

    expect(Grid.cellAt(result.state.puzzle.grid, Row.of(0), Col.of(0)).answerLetter).toBeNull();
    expect(result.state.cursor).toEqual({
      row: Row.of(0),
      col: Col.of(0),
      direction: 'down',
    });
  });
});

describe('handleSetMarker', () => {
  it('set-marker: no-op in design mode', () => {
    const state = makeState(5, [], { row: 0, col: 0, direction: 'across' }, 'design');
    const intent: BuilderIntent = { target: 'builder', kind: 'set-marker', axis: 'right', separator: 'space' };

    const result = handleSetMarker(state, intent);

    expect(result.state).toBe(state);
    expect(result.events).toEqual([]);
  });

  it('set-marker: no-op when cursor is null', () => {
    const state = makeState(5, []);
    const intent: BuilderIntent = { target: 'builder', kind: 'set-marker', axis: 'right', separator: 'space' };

    const result = handleSetMarker(state, intent);

    expect(result.state).toBe(state);
    expect(result.events).toEqual([]);
  });

  it('set-marker: no-op on black cursor cell (defensive)', () => {
    const state = makeState(5, [[0, 0]], { row: 0, col: 0, direction: 'across' });
    const intent: BuilderIntent = { target: 'builder', kind: 'set-marker', axis: 'right', separator: 'space' };

    const result = handleSetMarker(state, intent);

    expect(result.state).toBe(state);
    expect(result.events).toEqual([]);
  });

  it('set-marker: writes separator on cursor cell (right space)', () => {
    const state = makeState(5, [], { row: 0, col: 0, direction: 'across' });
    const intent: BuilderIntent = { target: 'builder', kind: 'set-marker', axis: 'right', separator: 'space' };

    const result = handleSetMarker(state, intent);

    expect(Grid.cellAt(result.state.puzzle.grid, Row.of(0), Col.of(0)).marker.right).toBe(
      'space',
    );
    expect(result.events).toEqual([]);
  });

  it('set-marker: overwrites an existing separator on the same axis', () => {
    const marker = CellMarker.write(CellMarker.EMPTY, 'right', 'hyphen');
    const state = makeState(5, [], { row: 0, col: 0, direction: 'across' }, 'fill', [], [
      [0, 0, marker],
    ]);
    const intent: BuilderIntent = { target: 'builder', kind: 'set-marker', axis: 'right', separator: 'space' };

    const result = handleSetMarker(state, intent);

    expect(Grid.cellAt(result.state.puzzle.grid, Row.of(0), Col.of(0)).marker.right).toBe(
      'space',
    );
    expect(result.events).toEqual([]);
  });

  it('set-marker: only affects the requested axis', () => {
    const marker = CellMarker.write(CellMarker.EMPTY, 'bottom', 'space');
    const state = makeState(5, [], { row: 0, col: 0, direction: 'across' }, 'fill', [], [
      [0, 0, marker],
    ]);
    const intent: BuilderIntent = { target: 'builder', kind: 'set-marker', axis: 'right', separator: 'hyphen' };

    const result = handleSetMarker(state, intent);
    const newMarker = Grid.cellAt(result.state.puzzle.grid, Row.of(0), Col.of(0)).marker;

    expect(newMarker.right).toBe('hyphen');
    expect(newMarker.bottom).toBe('space');
  });

  it('set-marker: updates puzzle.grid via Puzzle.withGrid', () => {
    const state = makeState(5, [], { row: 0, col: 0, direction: 'across' });
    const intent: BuilderIntent = { target: 'builder', kind: 'set-marker', axis: 'right', separator: 'space' };

    const result = handleSetMarker(state, intent);

    expect(result.state.puzzle.grid).not.toBe(state.puzzle.grid);
    expect(Grid.cellAt(result.state.puzzle.grid, Row.of(0), Col.of(0)).marker.right).toBe(
      'space',
    );
  });
});

describe('handleEditClue', () => {
  it('edit-clue: no-op in design mode', () => {
    const state = makeStateWithWords(4, [], 'design');
    const wordKey = state.puzzle.words[0]!.key;
    const intent: BuilderIntent = { target: 'builder', kind: 'edit-clue', wordKey, clue: 'New clue' };

    const result = handleEditClue(state, intent);

    expect(result.state).toBe(state);
    expect(result.events).toEqual([]);
  });

  it('edit-clue: no-op when wordKey not found (defensive)', () => {
    const state = makeStateWithWords(4, []);
    const wordKey: WordKey = {
      startRow: Row.of(999),
      startCol: Col.of(999),
      direction: 'across',
    };
    const intent: BuilderIntent = { target: 'builder', kind: 'edit-clue', wordKey, clue: 'New clue' };

    const result = handleEditClue(state, intent);

    expect(result.state).toBe(state);
    expect(result.events).toEqual([]);
  });

  it('edit-clue: updates clue of a head word (no chain)', () => {
    const state = makeStateWithWords(4, []);
    const wordKey = state.puzzle.words[0]!.key;
    const intent: BuilderIntent = { target: 'builder', kind: 'edit-clue', wordKey, clue: 'A fine clue' };

    const result = handleEditClue(state, intent);

    const updated = result.state.puzzle.words.find(w => WordKey.equals(w.key, wordKey));
    expect(updated).toBeDefined();
    expect(updated!.clue).toBe('A fine clue');
    expect(result.events).toEqual([]);
  });

  it('edit-clue: updates clue of a chain head word', () => {
    const state = withChain(makeStateWithWords(4, []), 0, 1);
    const headKey = state.puzzle.words[0]!.key;
    const targetKey = state.puzzle.words[1]!.key;
    const intent: BuilderIntent = { target: 'builder', kind: 'edit-clue', wordKey: headKey, clue: 'Head clue' };

    const result = handleEditClue(state, intent);

    const head = result.state.puzzle.words.find(w => WordKey.equals(w.key, headKey));
    const target = result.state.puzzle.words.find(w => WordKey.equals(w.key, targetKey));
    expect(head!.clue).toBe('Head clue');
    expect(target!.clue).toBe('');
    expect(result.events).toEqual([]);
  });

  it('edit-clue: rejects edit on non-head chain word with error toast', () => {
    const state = withChain(makeStateWithWords(4, []), 0, 1);
    const targetKey = state.puzzle.words[1]!.key;
    const intent: BuilderIntent = { target: 'builder', kind: 'edit-clue', wordKey: targetKey, clue: 'Bad clue' };

    const result = handleEditClue(state, intent);

    expect(result.state).toEqual(state);
    expect(result.events).toEqual([
      {
        kind: 'toast',
        toastKind: 'error',
        reason: { code: 'edit-clue-non-head' },
      },
    ]);
  });

  it('edit-clue: empty string clue allowed for head word', () => {
    const state = makeStateWithWords(4, []);
    const wordKey = state.puzzle.words[0]!.key;
    const words = state.puzzle.words.map(w =>
      WordKey.equals(w.key, wordKey) ? { ...w, clue: 'Prior' } : w,
    );
    const stateWithClue = { ...state, puzzle: Puzzle.withWords(state.puzzle, words) };
    const intent: BuilderIntent = { target: 'builder', kind: 'edit-clue', wordKey, clue: '' };

    const result = handleEditClue(stateWithClue, intent);

    const updated = result.state.puzzle.words.find(w => WordKey.equals(w.key, wordKey));
    expect(updated!.clue).toBe('');
    expect(result.events).toEqual([]);
  });

  it('edit-clue leaves typingFocusSeq unchanged', () => {
    const state = {
      ...makeStateWithWords(4, []),
      typingFocusSeq: 5,
    };
    const wordKey = state.puzzle.words[0]!.key;
    const intent: BuilderIntent = { target: 'builder', kind: 'edit-clue', wordKey, clue: 'A fine clue' };

    const result = handleEditClue(state, intent);

    const updated = result.state.puzzle.words.find(w => WordKey.equals(w.key, wordKey));
    expect(updated!.clue).toBe('A fine clue');
    expect(result.state.typingFocusSeq).toBe(5);
  });

  it('edit-clue: free-form clue preserved verbatim (whitespace, punctuation)', () => {
    const state = makeStateWithWords(4, []);
    const wordKey = state.puzzle.words[0]!.key;
    const clue = '  spaces & punct!  ';
    const intent: BuilderIntent = { target: 'builder', kind: 'edit-clue', wordKey, clue };

    const result = handleEditClue(state, intent);

    const updated = result.state.puzzle.words.find(w => WordKey.equals(w.key, wordKey));
    expect(updated!.clue).toBe('  spaces & punct!  ');
    expect(result.events).toEqual([]);
  });

  it('edit-clue: preserves puzzle.key and other words unchanged', () => {
    const state = makeStateWithWords(4, []);
    const wordKey = state.puzzle.words[0]!.key;
    const otherKey = state.puzzle.words[1]!.key;
    const words = state.puzzle.words.map(w =>
      WordKey.equals(w.key, otherKey) ? { ...w, clue: 'Original other' } : w,
    );
    const stateWithOtherClue = { ...state, puzzle: Puzzle.withWords(state.puzzle, words) };
    const intent: BuilderIntent = { target: 'builder', kind: 'edit-clue', wordKey, clue: 'Updated clue' };

    const result = handleEditClue(stateWithOtherClue, intent);

    expect(result.state.puzzle.key).toBe(stateWithOtherClue.puzzle.key);
    const other = result.state.puzzle.words.find(w => WordKey.equals(w.key, otherKey));
    expect(other!.clue).toBe('Original other');
    expect(result.state.puzzle.words).not.toBe(stateWithOtherClue.puzzle.words);
    expect(result.events).toEqual([]);
  });
});

describe('handleClickWord', () => {
  it('click-word: no-op in design mode', () => {
    const state = makeStateWithWords(4, [], 'design');
    const wordKey = state.puzzle.words[0]!.key;
    const intent: BuilderIntent = { target: 'builder', kind: 'click-clue-panel-word', wordKey };

    const result = handleClickWord(state, intent, rng);

    expect(result.state).toBe(state);
    expect(result.events).toEqual([]);
  });

  it('click-word: no-op when target wordKey not found (defensive)', () => {
    const state = makeStateWithWords(4, []);
    const wordKey: WordKey = {
      startRow: Row.of(999),
      startCol: Col.of(999),
      direction: 'across',
    };
    const intent: BuilderIntent = { target: 'builder', kind: 'click-clue-panel-word', wordKey };

    const result = handleClickWord(state, intent, rng);

    expect(result.state).toBe(state);
    expect(result.events).toEqual([]);
  });

  it('click-word: subMode=none navigates cursor to start cell + direction', () => {
    const state = makeStateWithWords(4, []);
    const wordKey = state.puzzle.words[1]!.key;
    const intent: BuilderIntent = { target: 'builder', kind: 'click-clue-panel-word', wordKey };

    const result = handleClickWord(state, intent, rng);

    expect(result.state.cursor).toEqual({
      row: wordKey.startRow,
      col: wordKey.startCol,
      direction: wordKey.direction,
    });
    expect(result.events).toEqual([]);
  });

  it('click-clue-panel-word (subMode none) bumps typingFocusSeq', () => {
    const state = {
      ...makeStateWithWords(4, []),
      typingFocusSeq: 5,
    };
    const wordKey = state.puzzle.words[1]!.key;
    const intent: BuilderIntent = { target: 'builder', kind: 'click-clue-panel-word', wordKey };

    const result = handleClickWord(state, intent, rng);

    expect(result.state.typingFocusSeq).toBe(6);
    expect(result.state.cursor).toEqual({
      row: wordKey.startRow,
      col: wordKey.startCol,
      direction: wordKey.direction,
    });
  });

  it('click-clue-panel-word in join sub-mode resolves the join without bumping typingFocusSeq', () => {
    const base = makeStateWithWords(4, []);
    const source = base.puzzle.words[0]!.key;
    const target = base.puzzle.words[1]!.key;
    const state = {
      ...base,
      typingFocusSeq: 5,
      subMode: { kind: 'join' as const, source },
    };
    const intent: BuilderIntent = { target: 'builder', kind: 'click-clue-panel-word', wordKey: target };

    const result = handleClickWord(state, intent, rng);

    const sourceAfter = result.state.puzzle.words.find(w => WordKey.equals(w.key, source));
    expect(sourceAfter!.nextWord).toEqual(target);
    expect(result.state.subMode).toEqual({ kind: 'none' });
    expect(result.state.typingFocusSeq).toBe(5);
  });

  it('click-word: subMode=join delegates to resolveJoin', () => {
    const state = makeStateWithWords(4, []);
    const source = state.puzzle.words[0]!.key;
    const target = state.puzzle.words[1]!.key;
    const stateWithJoin = { ...state, subMode: { kind: 'join' as const, source } };
    const intent: BuilderIntent = { target: 'builder', kind: 'click-grid-word', wordKey: target };

    const result = handleClickWord(stateWithJoin, intent, rng);

    const sourceAfter = result.state.puzzle.words.find(w => WordKey.equals(w.key, source));
    expect(sourceAfter!.nextWord).toEqual(target);
    expect(result.state.subMode).toEqual({ kind: 'none' });
    expect(result.events).toEqual([]);
  });

  it('click-word: subMode=reattach delegates to resolveReattach', () => {
    const clue = DisplacedClue.create(rng, 'reattached clue', 'across');
    const state = {
      ...makeStateWithWords(4, []),
      displacedClues: [clue],
      subMode: { kind: 'reattach' as const, displacedClueId: clue.id },
    };
    const target = state.puzzle.words[0]!.key;
    const intent: BuilderIntent = { target: 'builder', kind: 'click-clue-panel-word', wordKey: target };

    const result = handleClickWord(state, intent, rng);

    const targetAfter = result.state.puzzle.words.find(w => WordKey.equals(w.key, target));
    expect(targetAfter!.clue).toBe('reattached clue');
    expect(result.state.displacedClues).toEqual([]);
    expect(result.state.subMode).toEqual({ kind: 'none' });
    expect(result.events).toEqual([]);
  });

  it('click-word: subMode=join, source === target triggers join cancel — subMode becomes none', () => {
    const state = makeStateWithWords(4, []);
    const source = state.puzzle.words[0]!.key;
    const stateWithJoin = { ...state, subMode: { kind: 'join' as const, source } };
    const intent: BuilderIntent = { target: 'builder', kind: 'click-grid-word', wordKey: source };

    const result = handleClickWord(stateWithJoin, intent, rng);

    expect(result.state.subMode).toEqual({ kind: 'none' });
    expect(result.state.puzzle).toBe(stateWithJoin.puzzle);
    expect(result.events).toEqual([]);
  });
});
