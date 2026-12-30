import { describe, it, expect } from 'vitest';
import { deriveAnagramModalVM } from '../../../../src/ui/bindings/viewmodels/anagramVM';
import type { AnagramModalVM } from '../../../../src/ui/bindings/viewmodels/anagramVM';
import { Grid } from '../../../../src/domain/grid/Grid';
import { GridSize } from '../../../../src/domain/grid/GridSize';
import { Row } from '../../../../src/domain/grid/Row';
import { Col } from '../../../../src/domain/grid/Col';
import { Cell } from '../../../../src/domain/grid/Cell';
import { CellMarker } from '../../../../src/domain/grid/CellMarker';
import { Letter } from '../../../../src/domain/letter/Letter';
import { WordNumber } from '../../../../src/domain/word/WordNumber';
import { WordLength } from '../../../../src/domain/word/WordLength';
import type { Word } from '../../../../src/domain/word/Word';

import type { AnagramModalState } from '../../../../src/player/state/state';
import { whiteGrid } from '../../../helpers/whiteGrid';

function grid3x3(): Grid {
  return whiteGrid(GridSize.of(3));
}

function grid4x4(): Grid {
  return whiteGrid(GridSize.of(4));
}

function word3Across(): Word {
  return {
    key: { startRow: Row.of(0), startCol: Col.of(0), direction: 'across' },
    number: WordNumber.of(1),
    length: WordLength.of(3),
    clue: 'Test clue',
    nextWord: null,
  };
}

function word4Across(): Word {
  return {
    key: { startRow: Row.of(0), startCol: Col.of(0), direction: 'across' },
    number: WordNumber.of(1),
    length: WordLength.of(4),
    clue: 'Test clue',
    nextWord: null,
  };
}

function word3AcrossHead(): Word {
  return {
    key: { startRow: Row.of(0), startCol: Col.of(0), direction: 'across' },
    number: WordNumber.of(1),
    length: WordLength.of(3),
    clue: 'Head clue',
    nextWord: { startRow: Row.of(0), startCol: Col.of(2), direction: 'down' },
  };
}

function word4DownTail(): Word {
  return {
    key: { startRow: Row.of(0), startCol: Col.of(2), direction: 'down' },
    number: WordNumber.of(2),
    length: WordLength.of(4),
    clue: 'Tail clue',
    nextWord: null,
  };
}

function setPlayerLetter(grid: Grid, row: number, col: number, letter: string): Grid {
  const r = Row.of(row);
  const c = Col.of(col);
  const cell = Grid.cellAt(grid, r, c);
  const l = Letter.try(letter);
  expect(l).not.toBeNull();
  return Grid.setCell(grid, r, c, Cell.setPlayerLetter(cell, l!));
}

function setMarker(grid: Grid, row: number, col: number, flag: 'space-right' | 'space-bottom' | 'hyphen-right' | 'hyphen-bottom'): Grid {
  const r = Row.of(row);
  const c = Col.of(col);
  const cell = Grid.cellAt(grid, r, c);
  const axis = flag.endsWith('right') ? 'right' : 'bottom';
  const separator = flag.startsWith('space') ? 'space' : 'hyphen';
  return Grid.setCell(grid, r, c, Cell.setMarker(cell, CellMarker.write(cell.marker, axis, separator)));
}

function assertOpen(vm: AnagramModalVM | null): asserts vm is AnagramModalVM {
  expect(vm).not.toBeNull();
}

function makeLetters(s: string): Letter[] {
  return Array.from(s).map((ch) => {
    const l = Letter.try(ch);
    expect(l).not.toBeNull();
    return l!;
  });
}

function makeAnagramModal(
  input: string,
  scrambledArrangement: string | null,
  openedForWord: Word['key'] = { startRow: Row.of(0), startCol: Col.of(0), direction: 'across' },
): AnagramModalState {
  return {
    openedForWord,
    input,
    scrambledArrangement: scrambledArrangement === null ? null : makeLetters(scrambledArrangement),
  };
}

function makeAnagramModalAligned(
  input: string,
  scrambled: (string | null)[],
  openedForWord: Word['key'] = { startRow: Row.of(0), startCol: Col.of(0), direction: 'across' },
): AnagramModalState {
  return {
    openedForWord,
    input,
    scrambledArrangement: scrambled.map((ch) => (ch === null ? null : Letter.try(ch)!)),
  };
}

describe('deriveAnagramModalVM', () => {
  it('deriveAnagramModalVM: null anagramModal → null', () => {
    const result = deriveAnagramModalVM({ anagramModal: null, grid: grid3x3(), words: [] });
    expect(result).toBeNull();
  });

  it('deriveAnagramModalVM: openedForWord not found in words → null', () => {
    const modal = makeAnagramModal('ABC', null);
    const result = deriveAnagramModalVM({ anagramModal: modal, grid: grid3x3(), words: [] });
    expect(result).toBeNull();
  });

  it('deriveAnagramModalVM: open modal — tiles count matches word length; fixed positions show their grid letter', () => {
    let grid = grid3x3();
    grid = setPlayerLetter(grid, 0, 0, 'A');
    grid = setPlayerLetter(grid, 0, 2, 'C');
    const word = word3Across();
    const modal = makeAnagramModal('', null);
    const result = deriveAnagramModalVM({ anagramModal: modal, grid, words: [word] });
    assertOpen(result);
    expect(result.wordLength).toBe(3);
    expect(result.tiles).toHaveLength(3);
    expect(result.tiles[0]).toEqual({ position: 0, fixed: true, letter: 'A', separatorAfter: 'none' });
    expect(result.tiles[1]).toEqual({ position: 1, fixed: false, letter: null, separatorAfter: 'none' });
    expect(result.tiles[2]).toEqual({ position: 2, fixed: true, letter: 'C', separatorAfter: 'none' });
  });

  it('deriveAnagramModalVM: non-fixed positions get null when scrambledArrangement is null', () => {
    let grid = grid3x3();
    grid = setPlayerLetter(grid, 0, 0, 'A');
    grid = setPlayerLetter(grid, 0, 2, 'C');
    const word = word3Across();
    const modal = makeAnagramModal('ABC', null);
    const result = deriveAnagramModalVM({ anagramModal: modal, grid, words: [word] });
    assertOpen(result);
    const nonFixed = result.tiles.filter((t) => !t.fixed);
    expect(nonFixed.length).toBeGreaterThan(0);
    for (const tile of nonFixed) {
      expect(tile.letter).toBeNull();
    }
  });

  it('deriveAnagramModalVM: non-fixed positions show scrambledArrangement letters positionally (when present)', () => {
    let grid = grid3x3();
    grid = setPlayerLetter(grid, 0, 0, 'A');
    grid = setPlayerLetter(grid, 0, 2, 'C');
    const word = word3Across();
    const modal = makeAnagramModal('ABC', 'ABC');
    const result = deriveAnagramModalVM({ anagramModal: modal, grid, words: [word] });
    assertOpen(result);
    expect(result.tiles[0]).toEqual({ position: 0, fixed: true, letter: 'A', separatorAfter: 'none' });
    expect(result.tiles[1]).toEqual({ position: 1, fixed: false, letter: 'B', separatorAfter: 'none' });
    expect(result.tiles[2]).toEqual({ position: 2, fixed: true, letter: 'C', separatorAfter: 'none' });
  });

  it('deriveAnagramModalVM: non-fixed tile reads entries-aligned scrambledArrangement[i] (short input does not desync)', () => {
    let grid = grid3x3();
    grid = setPlayerLetter(grid, 0, 2, 'A');   // fix A at position 2
    const word = word3Across();
    const modal = makeAnagramModalAligned('B', ['B', null, 'A']);
    const result = deriveAnagramModalVM({ anagramModal: modal, grid, words: [word] });
    assertOpen(result);
    expect(result.tiles[0]).toEqual({ position: 0, fixed: false, letter: 'B', separatorAfter: 'none' });
    expect(result.tiles[1]).toEqual({ position: 1, fixed: false, letter: null, separatorAfter: 'none' });
    expect(result.tiles[2]).toEqual({ position: 2, fixed: true, letter: 'A', separatorAfter: 'none' });
  });

  it('deriveAnagramModalVM: tile separatorAfter echoes Anagram.buildWordModel separators', () => {
    let grid = grid3x3();
    grid = setPlayerLetter(grid, 0, 0, 'A');
    grid = setPlayerLetter(grid, 0, 1, 'B');
    grid = setPlayerLetter(grid, 0, 2, 'C');
    grid = setMarker(grid, 0, 0, 'space-right');
    grid = setMarker(grid, 0, 1, 'hyphen-right');
    const word = word3Across();
    const modal = makeAnagramModal('ABC', null);
    const result = deriveAnagramModalVM({ anagramModal: modal, grid, words: [word] });
    assertOpen(result);
    expect(result.tiles.map((t) => t.separatorAfter)).toEqual(['space', 'hyphen', 'none']);
  });

  it('deriveAnagramModalVM: input echoed unchanged; inputLength field no longer exists', () => {
    let grid = grid3x3();
    grid = setPlayerLetter(grid, 0, 0, 'A');
    grid = setPlayerLetter(grid, 0, 2, 'C');
    const word = word3Across();
    const modal = makeAnagramModal('XYZ', null);
    const result = deriveAnagramModalVM({ anagramModal: modal, grid, words: [word] });
    assertOpen(result);
    expect(result.input).toBe('XYZ');
    expect('inputLength' in result).toBe(false);
  });

  it('deriveAnagramModalVM: inputValid = Anagram.validateChainInput result; errorMessage = reason on invalid', () => {
    let grid = grid3x3();
    grid = setPlayerLetter(grid, 0, 0, 'A');
    grid = setPlayerLetter(grid, 0, 2, 'C');
    const word = word3Across();

    const shortResult = deriveAnagramModalVM({
      anagramModal: makeAnagramModal('AB', null),
      grid,
      words: [word],
    });
    assertOpen(shortResult);
    expect(shortResult.inputValid).toBe(false);
    expect(shortResult.errorMessage).toBe('Input must be 3 letters (got 2).');

    const missingResult = deriveAnagramModalVM({
      anagramModal: makeAnagramModal('ZZZ', null),
      grid,
      words: [word],
    });
    assertOpen(missingResult);
    expect(missingResult.inputValid).toBe(false);
    expect(missingResult.errorMessage).toBe('Input letters do not cover the fixed-position letters.');

    const validResult = deriveAnagramModalVM({
      anagramModal: makeAnagramModal('ABC', null),
      grid,
      words: [word],
    });
    assertOpen(validResult);
    expect(validResult.inputValid).toBe(true);
    expect(validResult.errorMessage).toBeNull();
  });

  it('deriveAnagramModalVM: expectedUniqueLetterCounts counts only fixed letters, sorted by count desc then letter asc', () => {
    let grid = grid3x3();
    grid = setPlayerLetter(grid, 0, 0, 'A');
    grid = setPlayerLetter(grid, 0, 1, 'A');
    grid = setPlayerLetter(grid, 0, 2, 'B');
    const word = word3Across();
    const result = deriveAnagramModalVM({
      anagramModal: makeAnagramModal('AAB', null),
      grid,
      words: [word],
    });
    assertOpen(result);
    expect(result.expectedUniqueLetterCounts).toEqual([
      { letter: 'A', count: 2 },
      { letter: 'B', count: 1 },
    ]);

    let grid4 = grid4x4();
    grid4 = setPlayerLetter(grid4, 0, 0, 'B');
    grid4 = setPlayerLetter(grid4, 0, 1, 'A');
    grid4 = setPlayerLetter(grid4, 0, 2, 'B');
    grid4 = setPlayerLetter(grid4, 0, 3, 'A');
    const result4 = deriveAnagramModalVM({
      anagramModal: makeAnagramModal('ABBA', null, word4Across().key),
      grid: grid4,
      words: [word4Across()],
    });
    assertOpen(result4);
    expect(result4.expectedUniqueLetterCounts).toEqual([
      { letter: 'A', count: 2 },
      { letter: 'B', count: 2 },
    ]);
  });

  it('deriveAnagramModalVM: scrambleEnabled true iff inputValid AND ≥1 non-fixed tile', () => {
    let grid = grid3x3();
    grid = setPlayerLetter(grid, 0, 0, 'A');
    grid = setPlayerLetter(grid, 0, 2, 'C');
    const word = word3Across();
    const modal = makeAnagramModal('ABC', null);
    const result = deriveAnagramModalVM({ anagramModal: modal, grid, words: [word] });
    assertOpen(result);
    expect(result.inputValid).toBe(true);
    expect(result.scrambleEnabled).toBe(true);
  });

  it('deriveAnagramModalVM: scrambleEnabled false when input is invalid', () => {
    let grid = grid3x3();
    grid = setPlayerLetter(grid, 0, 0, 'A');
    grid = setPlayerLetter(grid, 0, 2, 'C');
    const word = word3Across();
    const modal = makeAnagramModal('AB', null);
    const result = deriveAnagramModalVM({ anagramModal: modal, grid, words: [word] });
    assertOpen(result);
    expect(result.inputValid).toBe(false);
    expect(result.scrambleEnabled).toBe(false);
  });

  it('deriveAnagramModalVM: all-fixed word → scrambleEnabled false even if input valid', () => {
    let grid = grid3x3();
    grid = setPlayerLetter(grid, 0, 0, 'A');
    grid = setPlayerLetter(grid, 0, 1, 'B');
    grid = setPlayerLetter(grid, 0, 2, 'C');
    const word = word3Across();
    const modal = makeAnagramModal('ABC', null);
    const result = deriveAnagramModalVM({ anagramModal: modal, grid, words: [word] });
    assertOpen(result);
    expect(result.inputValid).toBe(true);
    expect(result.scrambleEnabled).toBe(false);
  });

  it('deriveAnagramModalVM: wordLength = word.length', () => {
    const grid = grid3x3();
    const word = word3Across();
    const modal = makeAnagramModal('', null);
    const result = deriveAnagramModalVM({ anagramModal: modal, grid, words: [word] });
    assertOpen(result);
    expect(result.wordLength).toBe(word.length);
  });

  it('deriveAnagramModalVM: gridSize = grid dimension (3x3 grid → 3)', () => {
    let grid = grid3x3();
    grid = setPlayerLetter(grid, 0, 0, 'A');
    grid = setPlayerLetter(grid, 0, 2, 'C');
    const word = word3Across();
    const modal = makeAnagramModal('', null);
    const result = deriveAnagramModalVM({ anagramModal: modal, grid, words: [word] });
    assertOpen(result);
    expect(result.gridSize).toBe(3);
  });

  it('deriveAnagramModalVM: gridSize tracks the grid, not a constant (4x4 grid → 4)', () => {
    let grid = grid4x4();
    grid = setPlayerLetter(grid, 0, 0, 'A');
    grid = setPlayerLetter(grid, 0, 2, 'C');
    const word = word4Across();
    const modal = makeAnagramModal('', null, word.key);
    const result = deriveAnagramModalVM({ anagramModal: modal, grid, words: [word] });
    assertOpen(result);
    expect(result.gridSize).toBe(4);
  });

  it('deriveAnagramModalVM: tiles span whole chain, total length = sum of member lengths', () => {
    const head = word3AcrossHead();
    const tail = word4DownTail();
    const modal = makeAnagramModal('', null, head.key);
    const result = deriveAnagramModalVM({
      anagramModal: modal,
      grid: grid4x4(),
      words: [head, tail],
    });
    assertOpen(result);
    expect(result.wordLength).toBe(7);
    expect(result.tiles).toHaveLength(7);
    expect(result.tiles.map((t) => t.separatorAfter)).toEqual([
      'none', 'none', 'none', 'none', 'none', 'none', 'none',
    ]);
    expect(result.tiles.map((t) => t.position)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('deriveAnagramModalVM: boundary separator between members follows the last-cell marker', () => {
    const head = word3AcrossHead();
    const tail = word4DownTail();
    const modal = makeAnagramModal('', null, head.key);

    let spaceBoundaryGrid = grid4x4();
    spaceBoundaryGrid = setMarker(spaceBoundaryGrid, 0, 1, 'space-right');
    spaceBoundaryGrid = setMarker(spaceBoundaryGrid, 0, 2, 'space-right');
    spaceBoundaryGrid = setMarker(spaceBoundaryGrid, 0, 2, 'hyphen-bottom');
    const spaceResult = deriveAnagramModalVM({
      anagramModal: modal,
      grid: spaceBoundaryGrid,
      words: [head, tail],
    });
    assertOpen(spaceResult);
    expect(spaceResult.tiles.map((t) => t.separatorAfter)).toEqual([
      'none', 'space', 'space', 'hyphen', 'none', 'none', 'none',
    ]);

    let hyphenBoundaryGrid = grid4x4();
    hyphenBoundaryGrid = setMarker(hyphenBoundaryGrid, 0, 1, 'space-right');
    hyphenBoundaryGrid = setMarker(hyphenBoundaryGrid, 0, 2, 'hyphen-right');
    hyphenBoundaryGrid = setMarker(hyphenBoundaryGrid, 0, 2, 'space-bottom');
    const hyphenResult = deriveAnagramModalVM({
      anagramModal: modal,
      grid: hyphenBoundaryGrid,
      words: [head, tail],
    });
    assertOpen(hyphenResult);
    expect(hyphenResult.tiles.map((t) => t.separatorAfter)).toEqual([
      'none', 'space', 'hyphen', 'space', 'none', 'none', 'none',
    ]);

    let noneBoundaryGrid = grid4x4();
    noneBoundaryGrid = setMarker(noneBoundaryGrid, 0, 1, 'space-right');
    noneBoundaryGrid = setMarker(noneBoundaryGrid, 0, 2, 'hyphen-bottom');
    const noneResult = deriveAnagramModalVM({
      anagramModal: modal,
      grid: noneBoundaryGrid,
      words: [head, tail],
    });
    assertOpen(noneResult);
    expect(noneResult.tiles.map((t) => t.separatorAfter)).toEqual([
      'none', 'space', 'none', 'hyphen', 'none', 'none', 'none',
    ]);
  });

  it("deriveAnagramModalVM: clueText is the opened word's clue", () => {
    const word = word3Across();
    const modal = makeAnagramModal('', null);
    const result = deriveAnagramModalVM({ anagramModal: modal, grid: grid3x3(), words: [word] });
    assertOpen(result);
    expect(result.clueText).toBe('Test clue');
  });

  it("deriveAnagramModalVM: chain modal shows the head clue, not the tail's", () => {
    const head = word3AcrossHead();
    const tail = word4DownTail();
    const modal = makeAnagramModal('', null, head.key);
    const result = deriveAnagramModalVM({
      anagramModal: modal,
      grid: grid4x4(),
      words: [head, tail],
    });
    assertOpen(result);
    expect(result.clueText).toBe('Head clue');
  });
});
