import { describe, it, expect } from 'vitest';
import { derivePlayerShellVM } from '../../../../src/ui/bindings/viewmodels/playerVM';
import type { PlayerShellVM } from '../../../../src/ui/bindings/viewmodels/playerVM';
import { Grid } from '../../../../src/domain/grid/Grid';
import { GridSize } from '../../../../src/domain/grid/GridSize';
import { Row } from '../../../../src/domain/grid/Row';
import { Col } from '../../../../src/domain/grid/Col';
import { Cell } from '../../../../src/domain/grid/Cell';
import { Letter } from '../../../../src/domain/letter/Letter';
import { Puzzle } from '../../../../src/domain/puzzle/Puzzle';
import { PuzzleKey } from '../../../../src/domain/puzzle/PuzzleKey';
import { Title } from '../../../../src/domain/puzzle/Title';
import { Author } from '../../../../src/domain/puzzle/Author';
import { WordKey } from '../../../../src/domain/word/WordKey';
import { WordNumber } from '../../../../src/domain/word/WordNumber';
import { WordLength } from '../../../../src/domain/word/WordLength';
import { WordDerivation } from '../../../../src/domain/word/WordDerivation';
import { Numbering } from '../../../../src/domain/word/Numbering';
import type { Direction } from '../../../../src/domain/word/Direction';
import type { Word } from '../../../../src/domain/word/Word';
import type { Cursor } from '../../../../src/domain/grid/Cursor';
import type { PlayerState, CheckResult, AnagramModalState } from '../../../../src/player/state/state';
import { whiteGrid } from '../../../helpers/whiteGrid';

function makeKey(): PuzzleKey {
  return PuzzleKey.try('00000000-0000-4000-8000-000000000000')!;
}

function makeBlankPuzzle(size: number): Puzzle {
  // Explicit white canvas: the fresh puzzle minter is all-black, but these
  // fixtures derive view-models over a white grid.
  const grid = whiteGrid(GridSize.of(size));
  return Puzzle.withWords(
    Puzzle.withGrid(Puzzle.blank(GridSize.of(size), makeKey()), grid),
    Numbering.assign(grid, WordDerivation.derive(grid)),
  );
}

function puzzleWithGrid(p: Puzzle, grid: Grid): Puzzle {
  return Puzzle.withGrid(p, grid);
}

function puzzleWithWords(p: Puzzle, words: Word[]): Puzzle {
  return Puzzle.withWords(p, words);
}

function puzzleWithMetadata(p: Puzzle, title: string, author: string): Puzzle {
  return Puzzle.withMetadata(p, Title.of(title), Author.of(author));
}

function setAnswerLetter(grid: Grid, row: number, col: number, letter: string): Grid {
  const r = Row.of(row);
  const c = Col.of(col);
  const cell = Grid.cellAt(grid, r, c);
  const l = Letter.try(letter);
  if (l === null) throw new Error(`Invalid letter: ${letter}`);
  return Grid.setCell(grid, r, c, Cell.setAnswerLetter(cell, l));
}

function setPlayerLetter(grid: Grid, row: number, col: number, letter: string): Grid {
  const r = Row.of(row);
  const c = Col.of(col);
  const cell = Grid.cellAt(grid, r, c);
  const l = Letter.try(letter);
  if (l === null) throw new Error(`Invalid letter: ${letter}`);
  return Grid.setCell(grid, r, c, Cell.setPlayerLetter(cell, l));
}

function makeWord(opts: {
  startRow: number;
  startCol: number;
  direction: Direction;
  number: number;
  length: number;
  clue?: string;
  nextWord?: WordKey | null;
}): Word {
  return {
    key: {
      startRow: Row.of(opts.startRow),
      startCol: Col.of(opts.startCol),
      direction: opts.direction,
    },
    number: WordNumber.of(opts.number),
    length: WordLength.of(opts.length),
    clue: opts.clue ?? '',
    nextWord: opts.nextWord ?? null,
  };
}

function makeImportState(
  lastImportReject: Extract<PlayerState, { phase: 'import' }>['lastImportReject'] = null,
): PlayerState {
  return { phase: 'import', lastImportReject };
}

// The solving branch of the shell, narrowed once so sub-VM assertions stay direct.
function solvingShell(state: PlayerState): Extract<PlayerShellVM, { phase: 'solving' }> {
  const vm = derivePlayerShellVM(state);
  if (vm.phase !== 'solving') throw new Error('expected solving phase');
  return vm;
}

function makeSolvingState(opts: {
  puzzle: Puzzle;
  cursor?: Cursor;
  checkResult?: CheckResult | null;
  anagram?: AnagramModalState | null;
}): Extract<PlayerState, { phase: 'solving' }> {
  return {
    phase: 'solving',
    puzzle: opts.puzzle,
    cursor: opts.cursor ?? null,
    checkResult: opts.checkResult ?? null,
    anagram: opts.anagram ?? null,
    typingFocusSeq: 0,
  };
}

function makeCheckResult(
  classification: CheckResult['classification'],
  incorrectCount: number,
  emptyCount: number,
): CheckResult {
  const incorrectCells: { row: Row; col: Col }[] = [];
  for (let i = 0; i < incorrectCount; i++) {
    incorrectCells.push({ row: Row.of(0), col: Col.of(i) });
  }
  const emptyCells: { row: Row; col: Col }[] = [];
  for (let i = 0; i < emptyCount; i++) {
    emptyCells.push({ row: Row.of(1), col: Col.of(i) });
  }
  return { classification, incorrectCells, emptyCells };
}

function makeCursor(row: number, col: number, direction: Direction): Cursor {
  return { row: Row.of(row), col: Col.of(col), direction };
}

function makeAnagramModal(openedForWord: WordKey, input: string = ''): AnagramModalState {
  return { openedForWord, input, scrambledArrangement: null };
}

describe('derivePlayerShellVM: banner', () => {
  it('banner: cursor null + real puzzle → nulls', () => {
    const state = makeSolvingState({ puzzle: makeBlankPuzzle(3) });
    const vm = solvingShell(state);
    expect(vm.banner).toEqual({
      wordNumber: null,
      direction: null,
      displayClue: null,
      lengthPatternLabel: null,
      announcement: '',
    });
  });

  it('banner: cursor set on a head word → wordNumber, direction, clue, lengthPatternLabel populated', () => {
    let puzzle = makeBlankPuzzle(3);
    const word = makeWord({
      startRow: 0,
      startCol: 0,
      direction: 'across',
      number: 1,
      length: 3,
      clue: 'Head clue',
    });
    puzzle = puzzleWithWords(puzzle, [word]);
    const state = makeSolvingState({ puzzle, cursor: makeCursor(0, 1, 'across') });
    const vm = solvingShell(state);
    expect(vm.banner.wordNumber).toBe(1);
    expect(vm.banner.direction).toBe('across');
    expect(vm.banner.displayClue).toBe('Head clue');
    expect(vm.banner.lengthPatternLabel).toBe('(3)');
  });

  it('banner: cursor set on a non-head word → displayClue="See N Direction", lengthPatternLabel=null, wordNumber/direction still present', () => {
    let puzzle = makeBlankPuzzle(3);
    const head = makeWord({
      startRow: 0,
      startCol: 0,
      direction: 'across',
      number: 1,
      length: 3,
      clue: 'Head clue',
    });
    const tail = makeWord({
      startRow: 0,
      startCol: 0,
      direction: 'down',
      number: 2,
      length: 3,
      clue: '',
    });
    puzzle = puzzleWithWords(puzzle, [{ ...head, nextWord: tail.key }, tail]);
    const state = makeSolvingState({ puzzle, cursor: makeCursor(0, 0, 'down') });
    const vm = solvingShell(state);
    expect(vm.banner.wordNumber).toBe(2);
    expect(vm.banner.direction).toBe('down');
    expect(vm.banner.displayClue).toBe('See 1 Across');
    expect(vm.banner.lengthPatternLabel).toBeNull();
  });

  it('banner: cursor on head word → announcement "1 across: Head clue (3)"', () => {
    let puzzle = makeBlankPuzzle(3);
    const word = makeWord({
      startRow: 0,
      startCol: 0,
      direction: 'across',
      number: 1,
      length: 3,
      clue: 'Head clue',
    });
    puzzle = puzzleWithWords(puzzle, [word]);
    const state = makeSolvingState({ puzzle, cursor: makeCursor(0, 1, 'across') });
    const vm = solvingShell(state);
    expect(vm.banner.announcement).toBe('1 across: Head clue (3)');
  });

  it('banner: cursor on non-head word → announcement "2 down: See 1 Across" with no length-pattern suffix', () => {
    let puzzle = makeBlankPuzzle(3);
    const head = makeWord({
      startRow: 0,
      startCol: 0,
      direction: 'across',
      number: 1,
      length: 3,
      clue: 'Head clue',
    });
    const tail = makeWord({
      startRow: 0,
      startCol: 0,
      direction: 'down',
      number: 2,
      length: 3,
      clue: '',
    });
    puzzle = puzzleWithWords(puzzle, [{ ...head, nextWord: tail.key }, tail]);
    const state = makeSolvingState({ puzzle, cursor: makeCursor(0, 0, 'down') });
    const vm = solvingShell(state);
    expect(vm.banner.announcement).toBe('2 down: See 1 Across');
  });
});

describe('derivePlayerShellVM: cluePanel', () => {
  it('cluePanel: solving shell → CluePanelVM with all builder-only affordances false', () => {
    const head = makeWord({
      startRow: 0,
      startCol: 0,
      direction: 'across',
      number: 1,
      length: 3,
      clue: 'Head clue',
    });
    const tail = makeWord({
      startRow: 0,
      startCol: 0,
      direction: 'down',
      number: 2,
      length: 3,
      clue: '',
    });
    const words = [{ ...head, nextWord: tail.key }, tail];
    const puzzle = puzzleWithWords(makeBlankPuzzle(3), words);
    const state = makeSolvingState({ puzzle });
    const vm = solvingShell(state);
    for (const entry of [...vm.cluePanel.across, ...vm.cluePanel.down]) {
      expect(entry.isStartableJoinSource).toBe(false);
      expect(entry.isLinkableFromJoinSource).toBe(false);
      expect(entry.isUnjoinable).toBe(false);
    }
  });

  it('cluePanel: cursor on the highlighted word → highlightedId reflects the selected word; across/down sorted by WordNumber', () => {
    const across2 = makeWord({ startRow: 2, startCol: 0, direction: 'across', number: 3, length: 2 });
    const across1 = makeWord({ startRow: 0, startCol: 0, direction: 'across', number: 1, length: 2 });
    const down2 = makeWord({ startRow: 0, startCol: 2, direction: 'down', number: 4, length: 2 });
    const down1 = makeWord({ startRow: 0, startCol: 0, direction: 'down', number: 1, length: 3 });
    const puzzle = puzzleWithWords(makeBlankPuzzle(3), [across2, down2, across1, down1]);
    const highlighted = across1.key;
    const state = makeSolvingState({ puzzle, cursor: makeCursor(0, 0, 'across') });
    const vm = solvingShell(state);
    expect(vm.cluePanel.highlightedId).toBe(WordKey.toCanonical(highlighted));
    expect(vm.cluePanel.across.map((e) => e.number)).toEqual([1, 3]);
    expect(vm.cluePanel.down.map((e) => e.number)).toEqual([1, 4]);
  });
});

describe('derivePlayerShellVM: toolbar', () => {
  it('toolbar: solving phase with cursor on a word → canCheck/canReset/canImportNew=true, canOpenAnagram=true', () => {
    const word = makeWord({ startRow: 0, startCol: 0, direction: 'across', number: 1, length: 3 });
    const puzzle = puzzleWithWords(makeBlankPuzzle(3), [word]);
    const state = makeSolvingState({ puzzle, cursor: makeCursor(0, 1, 'across') });
    const vm = solvingShell(state);
    expect(vm.toolbar.canCheck).toBe(true);
    expect(vm.toolbar.canReset).toBe(true);
    expect(vm.toolbar.canImportNew).toBe(true);
    expect(vm.toolbar.canOpenAnagram).toBe(true);
  });

  it('toolbar: solving phase with cursor null → canOpenAnagram=false', () => {
    const state = makeSolvingState({ puzzle: makeBlankPuzzle(3) });
    const vm = solvingShell(state);
    expect(vm.toolbar.canOpenAnagram).toBe(false);
  });

  it('toolbar: solving phase with cursor on a stray cell (no word) → canOpenAnagram=false', () => {
    let puzzle = makeBlankPuzzle(3);
    let grid = puzzle.grid;
    grid = Grid.setCell(grid, Row.of(2), Col.of(1), Cell.black());
    const words = Numbering.assign(grid, WordDerivation.derive(grid));
    puzzle = puzzleWithWords(puzzleWithGrid(puzzle, grid), words);
    const state = makeSolvingState({
      puzzle,
      cursor: makeCursor(2, 2, 'across'),
    });
    const vm = solvingShell(state);
    expect(vm.toolbar.canOpenAnagram).toBe(false);
  });

  it('toolbar: solving phase with checkResult containing incorrectCells → canClearErrors=true', () => {
    const state = makeSolvingState({
      puzzle: makeBlankPuzzle(3),
      checkResult: makeCheckResult('complete-incorrect', 2, 0),
    });
    const vm = solvingShell(state);
    expect(vm.toolbar.canClearErrors).toBe(true);
  });

  it('toolbar: solving phase with checkResult containing no incorrectCells → canClearErrors=false', () => {
    const state = makeSolvingState({
      puzzle: makeBlankPuzzle(3),
      checkResult: makeCheckResult('complete-correct', 0, 0),
    });
    const vm = solvingShell(state);
    expect(vm.toolbar.canClearErrors).toBe(false);
  });
});

describe('derivePlayerShellVM: checkResult', () => {
  it('checkResult: solving state with checkResult null → null', () => {
    const state = makeSolvingState({ puzzle: makeBlankPuzzle(3) });
    expect(solvingShell(state).checkResult).toBeNull();
  });

  it('checkResult: complete-correct → message "Puzzle solved!" and counts from result', () => {
    const result = makeCheckResult('complete-correct', 0, 0);
    const vm = solvingShell(makeSolvingState({ puzzle: makeBlankPuzzle(3), checkResult: result })).checkResult;
    expect(vm).toEqual({
      classification: 'complete-correct',
      incorrectCount: 0,
      emptyCount: 0,
      message: 'Puzzle solved!',
      announcement: 'Puzzle solved!',
    });
  });

  it('checkResult: incomplete-correct → "Looks good so far..." message and counts', () => {
    const result = makeCheckResult('incomplete-correct', 0, 3);
    const vm = solvingShell(makeSolvingState({ puzzle: makeBlankPuzzle(3), checkResult: result })).checkResult;
    expect(vm?.message).toBe(
      'Looks good so far. No incorrect letters, but some empty cells remain.',
    );
    expect(vm?.incorrectCount).toBe(0);
    expect(vm?.emptyCount).toBe(3);
  });

  it('checkResult: complete-incorrect → "Some letters are incorrect." message and counts', () => {
    const result = makeCheckResult('complete-incorrect', 2, 0);
    const vm = solvingShell(makeSolvingState({ puzzle: makeBlankPuzzle(3), checkResult: result })).checkResult;
    expect(vm?.message).toBe('Some letters are incorrect.');
    expect(vm?.incorrectCount).toBe(2);
    expect(vm?.emptyCount).toBe(0);
  });

  it('checkResult: incomplete-incorrect → "Some letters are incorrect and some cells are empty." message and counts', () => {
    const result = makeCheckResult('incomplete-incorrect', 1, 2);
    const vm = solvingShell(makeSolvingState({ puzzle: makeBlankPuzzle(3), checkResult: result })).checkResult;
    expect(vm?.message).toBe('Some letters are incorrect and some cells are empty.');
    expect(vm?.incorrectCount).toBe(1);
    expect(vm?.emptyCount).toBe(2);
  });

  it('checkResult: incorrectCount and emptyCount reflect checkResult.incorrectCells.length and .emptyCells.length', () => {
    const result = makeCheckResult('incomplete-incorrect', 5, 7);
    const vm = solvingShell(makeSolvingState({ puzzle: makeBlankPuzzle(3), checkResult: result })).checkResult;
    expect(vm?.incorrectCount).toBe(5);
    expect(vm?.emptyCount).toBe(7);
  });

  it('checkResult: complete-correct → announcement "Puzzle solved!"', () => {
    const result = makeCheckResult('complete-correct', 0, 0);
    const vm = solvingShell(makeSolvingState({ puzzle: makeBlankPuzzle(3), checkResult: result })).checkResult;
    expect(vm?.announcement).toBe('Puzzle solved!');
  });

  it('checkResult: incomplete-incorrect 1/2 → announcement includes " (1 incorrect) (2 empty)"', () => {
    const result = makeCheckResult('incomplete-incorrect', 1, 2);
    const vm = solvingShell(makeSolvingState({ puzzle: makeBlankPuzzle(3), checkResult: result })).checkResult;
    expect(vm?.announcement).toBe(
      'Some letters are incorrect and some cells are empty. (1 incorrect) (2 empty)',
    );
  });

  it('checkResult: incorrectCount 0 → no incorrect clause in announcement', () => {
    const result = makeCheckResult('incomplete-correct', 0, 3);
    const vm = solvingShell(makeSolvingState({ puzzle: makeBlankPuzzle(3), checkResult: result })).checkResult;
    expect(vm?.announcement).toBe(
      'Looks good so far. No incorrect letters, but some empty cells remain. (3 empty)',
    );
    expect(vm?.announcement).not.toContain('incorrect)');
  });
});

describe('derivePlayerShellVM', () => {
  it('derivePlayerShellVM: import phase returns a view-model with only phase and importError', () => {
    const state = makeImportState({ code: 'import-file-incomplete' });
    const vm = derivePlayerShellVM(state);
    expect(Object.keys(vm)).toEqual(['phase', 'importError']);
    expect(vm.phase).toBe('import');
    if (vm.phase !== 'import') throw new Error('unreachable');
    expect(vm.importError).toBe('Only complete puzzle files can be loaded into the Player.');

    const empty = derivePlayerShellVM(makeImportState());
    if (empty.phase !== 'import') throw new Error('unreachable');
    expect(empty.importError).toBeNull();
  });

  it('derivePlayerShellVM: import phase renders the parse-failure list joined with newlines into importError', () => {
    const vm = derivePlayerShellVM(
      makeImportState({ code: 'import-parse-failures', messages: ['first failure', 'second failure'] }),
    );

    expect(vm.phase).toBe('import');
    if (vm.phase !== 'import') throw new Error('unreachable');
    expect(vm.importError).toBe('first failure\nsecond failure');
  });

  it('derivePlayerShellVM: solving phase returns the full view-model', () => {
    let puzzle = puzzleWithMetadata(makeBlankPuzzle(3), 'Test Title', 'Test Author');
    const word = makeWord({
      startRow: 0,
      startCol: 0,
      direction: 'across',
      number: 1,
      length: 3,
      clue: 'Head clue',
    });
    puzzle = puzzleWithWords(puzzle, [word]);
    const state = makeSolvingState({ puzzle });
    const vm = derivePlayerShellVM(state);
    expect(vm.phase).toBe('solving');
    if (vm.phase !== 'solving') throw new Error('unreachable');
    expect(vm.title).toBe('Test Title');
    expect(vm.author).toBe('Test Author');
    expect(vm.grid).toBeDefined();
    expect(vm.banner).toBeDefined();
    expect(vm.cluePanel).toBeDefined();
    expect(vm.toolbar).toBeDefined();
    expect(vm.anagram).toBeDefined();
    expect(vm.checkResult).toBeDefined();
  });

  it('derivePlayerShellVM: solving phase empty cursor → phase="solving"; grid empty cursor reflected; banner nulls', () => {
    let puzzle = puzzleWithMetadata(makeBlankPuzzle(3), 'Test Title', 'Test Author');
    const word = makeWord({
      startRow: 0,
      startCol: 0,
      direction: 'across',
      number: 1,
      length: 3,
      clue: 'Head clue',
    });
    puzzle = puzzleWithWords(puzzle, [word]);
    const state = makeSolvingState({ puzzle });
    const vm = derivePlayerShellVM(state);
    expect(vm.phase).toBe('solving');
    if (vm.phase !== 'solving') throw new Error('unreachable');
    expect(vm.title).toBe('Test Title');
    expect(vm.author).toBe('Test Author');
    expect(vm.banner).toEqual({
      wordNumber: null,
      direction: null,
      displayClue: null,
      lengthPatternLabel: null,
      announcement: '',
    });
  });

  it('derivePlayerShellVM: solving phase with cursor on word — banner populated', () => {
    let puzzle = makeBlankPuzzle(3);
    const word = makeWord({
      startRow: 0,
      startCol: 0,
      direction: 'across',
      number: 1,
      length: 3,
      clue: 'Head clue',
    });
    puzzle = puzzleWithWords(puzzle, [word]);
    const state = makeSolvingState({ puzzle, cursor: makeCursor(0, 1, 'across') });
    const vm = derivePlayerShellVM(state);
    expect(vm.phase).toBe('solving');
    if (vm.phase !== 'solving') throw new Error('unreachable');
    expect(vm.banner.wordNumber).toBe(1);
    expect(vm.banner.displayClue).toBe('Head clue');
  });

  it('derivePlayerShellVM: solving phase grid whichLetter=player (playerLetter used for letter extraction)', () => {
    let puzzle = makeBlankPuzzle(3);
    let grid = puzzle.grid;
    grid = setAnswerLetter(grid, 0, 0, 'A');
    grid = setPlayerLetter(grid, 0, 0, 'Z');
    puzzle = puzzleWithGrid(puzzle, grid);
    const state = makeSolvingState({ puzzle, cursor: makeCursor(0, 0, 'across') });
    const vm = derivePlayerShellVM(state);
    expect(vm.phase).toBe('solving');
    if (vm.phase !== 'solving') throw new Error('unreachable');
    expect(vm.grid.cells[0]![0]!.letter).toBe('Z');
  });

  it('derivePlayerShellVM: anagram modal open when state.anagram exists — anagram is non-null', () => {
    let puzzle = makeBlankPuzzle(3);
    const word = makeWord({
      startRow: 0,
      startCol: 0,
      direction: 'across',
      number: 1,
      length: 3,
      clue: 'Head clue',
    });
    puzzle = puzzleWithWords(puzzle, [word]);
    let grid = puzzle.grid;
    grid = setAnswerLetter(grid, 0, 0, 'A');
    grid = setAnswerLetter(grid, 0, 2, 'C');
    puzzle = puzzleWithGrid(puzzle, grid);
    const state = makeSolvingState({
      puzzle,
      cursor: makeCursor(0, 1, 'across'),
      anagram: makeAnagramModal(word.key, 'ABC'),
    });
    const vm = derivePlayerShellVM(state);
    expect(vm.phase).toBe('solving');
    if (vm.phase !== 'solving') throw new Error('unreachable');
    expect(vm.anagram).not.toBeNull();
    expect(vm.anagram!.input).toBe('ABC');
    expect(vm.anagram!.wordLength).toBe(3);
  });

  it('derivePlayerShellVM: grid highlights all chain members when cursor on a chain member', () => {
    let puzzle = makeBlankPuzzle(3);
    const head = makeWord({
      startRow: 0,
      startCol: 0,
      direction: 'across',
      number: 1,
      length: 3,
      clue: 'Head clue',
    });
    const tail = makeWord({
      startRow: 2,
      startCol: 0,
      direction: 'across',
      number: 2,
      length: 3,
      clue: '',
    });
    puzzle = puzzleWithWords(puzzle, [{ ...head, nextWord: tail.key }, tail]);
    const state = makeSolvingState({ puzzle, cursor: makeCursor(2, 0, 'across') });
    const vm = derivePlayerShellVM(state);
    expect(vm.phase).toBe('solving');
    if (vm.phase !== 'solving') throw new Error('unreachable');

    const cell = (r: number, c: number) => vm.grid.cells[r]![c]!;
    expect(cell(0, 0).hilite).toBe('in-word');
    expect(cell(0, 1).hilite).toBe('in-word');
    expect(cell(0, 2).hilite).toBe('in-word');
    expect(cell(2, 0).hilite).toBe('selected');
    expect(cell(2, 1).hilite).toBe('in-word');
    expect(cell(2, 2).hilite).toBe('in-word');
    expect(cell(1, 0).hilite).toBe('none');
    expect(cell(1, 1).hilite).toBe('none');
    expect(cell(1, 2).hilite).toBe('none');
  });
});
