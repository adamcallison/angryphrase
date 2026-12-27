import { describe, expect, it } from 'vitest';
import {
  handleConfirmImportPuzzle,
  handleExportComplete,
  handleExportIncomplete,
  handleReportImportReadFailure,
  handleReportPickFailure,
  handleRequestImportPuzzle,
} from '../../../../src/builder/state/internal/importExport';
import { BuilderState } from '../../../../src/builder/state/state';
import { SeededRng } from '../../../fakes/SeededRng';
import { GridSize } from '../../../../src/domain/grid/GridSize';
import { PuzzleKey } from '../../../../src/domain/puzzle/PuzzleKey';
import { Puzzle } from '../../../../src/domain/puzzle/Puzzle';
import { Grid } from '../../../../src/domain/grid/Grid';
import { Cell } from '../../../../src/domain/grid/Cell';
import { Letter } from '../../../../src/domain/letter/Letter';
import { Row } from '../../../../src/domain/grid/Row';
import { Col } from '../../../../src/domain/grid/Col';
import { DisplacedClue } from '../../../../src/domain/builder/DisplacedClue';
import type { Direction } from '../../../../src/domain/word/Direction';
import type { SymmetryKind } from '../../../../src/domain/grid/Symmetry';
import { parsePuzzle, serializeComplete, serializeIncomplete } from '../../../../src/domain/format/v1Json';
import { CompletenessCheck } from '../../../../src/domain/puzzle/CompletenessCheck';
import { ChainIndex } from '../../../../src/domain/chain/ChainIndex';
import { WordKey } from '../../../../src/domain/word/WordKey';
import { WordNumber } from '../../../../src/domain/word/WordNumber';
import { WordDerivation } from '../../../../src/domain/word/WordDerivation';
import { Numbering } from '../../../../src/domain/word/Numbering';
import { whiteGrid } from '../../../helpers/whiteGrid';

// Fixture key reused from test/domain/format/v1.test.ts minimal valid puzzles.
const VALID_UUID = '00000000-0000-4000-8000-000000000000';

const rng = new SeededRng(42);

function blankState() {
  return BuilderState.blank(GridSize.of(2), PuzzleKey.generate(new SeededRng(1)));
}

function makeCellJson(black: boolean, letter: string | null = null) {
  return {
    black,
    puzzleLetter: letter,
    spaceRight: false,
    spaceBottom: false,
    hyphenRight: false,
    hyphenBottom: false,
  };
}

function makeWordJson(
  startRow: number,
  startCol: number,
  direction: Direction,
  length: number,
  clue: string,
  nextWord: { startRow: number; startCol: number; direction: Direction } | null = null,
) {
  return {
    startRow,
    startCol,
    direction,
    length,
    clue,
    nextWord,
  };
}

function validIncompleteJson() {
  return JSON.stringify({
    version: 1,
    type: 'incomplete',
    key: VALID_UUID,
    gridSize: 2,
    title: 'Title',
    author: 'Author',
    grid: [
      [makeCellJson(false), makeCellJson(false)],
      [makeCellJson(true), makeCellJson(true)],
    ],
    words: [makeWordJson(0, 0, 'across', 2, '')],
    displacedClues: [],
  });
}

function validCompleteJson() {
  return JSON.stringify({
    version: 1,
    type: 'complete',
    key: VALID_UUID,
    gridSize: 2,
    title: 'Title',
    author: 'Author',
    grid: [
      [makeCellJson(false, 'A'), makeCellJson(false, 'B')],
      [makeCellJson(true), makeCellJson(true)],
    ],
    words: [makeWordJson(0, 0, 'across', 2, 'Head clue')],
  });
}

function invalidJson() {
  return JSON.stringify({
    version: 6,
    type: 'incomplete',
    key: VALID_UUID,
    gridSize: 2,
    title: 'Title',
    author: 'Author',
    grid: [
      [makeCellJson(false), makeCellJson(false)],
      [makeCellJson(true), makeCellJson(true)],
    ],
    words: [makeWordJson(0, 0, 'across', 2, '')],
    displacedClues: [],
  });
}

function validV3IncompleteJson(symmetries: SymmetryKind[]) {
  return JSON.stringify({
    version: 3,
    type: 'incomplete',
    key: VALID_UUID,
    gridSize: 2,
    title: 'Title',
    author: 'Author',
    grid: [
      [makeCellJson(false), makeCellJson(false)],
      [makeCellJson(true), makeCellJson(true)],
    ],
    words: [makeWordJson(0, 0, 'across', 2, '')],
    displacedClues: [],
    symmetries,
  });
}

function nonBlankState() {
  const base = blankState();
  const grid = Grid.setCell(
    base.puzzle.grid,
    Row.of(0),
    Col.of(0),
    Cell.setAnswerLetter(Cell.white(), Letter.try('A')!),
  );
  return { ...base, puzzle: Puzzle.withGrid(base.puzzle, grid) };
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LETTERS = Letter.from(ALPHABET);

function fillAllAnswerLetters(state: BuilderState): BuilderState {
  const grid = state.puzzle.grid;
  const size = grid.length;
  let newGrid = grid;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const letter = LETTERS[(r * size + c) % LETTERS.length]!;
      newGrid = Grid.setCell(
        newGrid,
        Row.of(r),
        Col.of(c),
        Cell.setAnswerLetter(Grid.cellAt(newGrid, Row.of(r), Col.of(c)), letter),
      );
    }
  }
  return { ...state, puzzle: Puzzle.withGrid(state.puzzle, newGrid) };
}

function withDerivedWords(state: BuilderState): BuilderState {
  const derived = WordDerivation.derive(state.puzzle.grid);
  const words = Numbering.assign(state.puzzle.grid, derived);
  return { ...state, puzzle: Puzzle.withWords(state.puzzle, words) };
}

function withHeadClues(state: BuilderState, clue: string): BuilderState {
  const index = ChainIndex.build(state.puzzle.words);
  const words = state.puzzle.words.map((w) =>
    index.isHead(w.key) ? { ...w, clue } : { ...w, clue: '' },
  );
  return { ...state, puzzle: Puzzle.withWords(state.puzzle, words) };
}

function completeState(size: number): BuilderState {
  // Explicit white canvas: the fresh-state minter is all-black, but this
  // fixture fills every cell with an answer letter.
  const base = BuilderState.blank(GridSize.of(size), PuzzleKey.generate(new SeededRng(1)));
  const onWhite = { ...base, puzzle: Puzzle.withGrid(base.puzzle, whiteGrid(GridSize.of(size))) };
  return withHeadClues(
    withDerivedWords(fillAllAnswerLetters(onWhite)),
    'Head clue',
  );
}

function completeStateWithChain(): BuilderState {
  const base = completeState(5);
  const firstAcross = base.puzzle.words.find(
    (w) => w.key.startRow === Row.of(0) && w.key.direction === 'across',
  );
  const secondAcross = base.puzzle.words.find(
    (w) => w.key.startRow === Row.of(1) && w.key.direction === 'across',
  );
  if (!firstAcross || !secondAcross) {
    throw new Error('completeStateWithChain: expected across words');
  }
  const chained = base.puzzle.words.map((w) => {
    if (WordKey.equals(w.key, firstAcross.key)) {
      return { ...w, nextWord: secondAcross.key };
    }
    if (WordKey.equals(w.key, secondAcross.key)) {
      return { ...w, clue: '' };
    }
    return w;
  });
  return { ...base, puzzle: Puzzle.withWords(base.puzzle, chained) };
}

// Explicit white canvas: the fresh-state minter is all-black, but the
// incomplete-puzzle fixtures need empty white cells to be incomplete.
function whiteCanvasState(): BuilderState {
  const base = BuilderState.blank(GridSize.of(2), PuzzleKey.generate(new SeededRng(1)));
  return { ...base, puzzle: Puzzle.withGrid(base.puzzle, whiteGrid(GridSize.of(2))) };
}

describe('request-import-puzzle', () => {
  it('when blank, executes import directly', () => {
    const state = blankState();
    const json = validIncompleteJson();
    const intent = { target: 'builder' as const, kind: 'request-import-puzzle' as const, fileContent: json };

    const result = handleRequestImportPuzzle(state, intent);

    expect(result.state.puzzle.key).toBe(PuzzleKey.try(VALID_UUID));
    expect(result.state.puzzle.gridSize).toBe(GridSize.of(2));
    expect(result.state.mode).toBe('fill');
    expect(result.state.subMode).toEqual({ kind: 'none' });
    expect(result.state.cursor).toBeNull();
    expect(result.events).toEqual([]);
  });

  it('when blank, accepts a complete file too', () => {
    const state = blankState();
    const json = validCompleteJson();
    const intent = { target: 'builder' as const, kind: 'request-import-puzzle' as const, fileContent: json };

    const result = handleRequestImportPuzzle(state, intent);

    expect(result.state.puzzle.key).toBe(PuzzleKey.try(VALID_UUID));
    expect(result.state.displacedClues).toEqual([]);
    expect(result.state.mode).toBe('fill');
    expect(result.state.cursor).toBeNull();
    expect(result.events).toEqual([]);
  });

  it('blank + invalid json → emits toast with parsed failures, state unchanged', () => {
    const state = blankState();
    const json = invalidJson();
    const intent = { target: 'builder' as const, kind: 'request-import-puzzle' as const, fileContent: json };

    const result = handleRequestImportPuzzle(state, intent);

    expect(result.state).toEqual(state);
    expect(result.events).toHaveLength(1);
    expect(result.events[0]).toEqual({
      kind: 'toast',
      toastKind: 'error',
      reason: { code: 'import-parse-failures', messages: ['Unknown or missing version.'] },
    });
  });

  it('blank + malformed JSON (non-JSON text) → toast with "File is not valid JSON."', () => {
    const state = blankState();
    const intent = { target: 'builder' as const, kind: 'request-import-puzzle' as const, fileContent: '{not json' };

    const result = handleRequestImportPuzzle(state, intent);

    expect(result.state).toEqual(state);
    expect(result.events).toHaveLength(1);
    expect(result.events[0]).toEqual({
      kind: 'toast',
      toastKind: 'error',
      reason: { code: 'import-parse-failures', messages: ['File is not valid JSON.'] },
    });
  });

  it('when NOT blank, emits modal-request with confirm-import-puzzle + fileContent', () => {
    const state = nonBlankState();
    const json = validIncompleteJson();
    const intent = { target: 'builder' as const, kind: 'request-import-puzzle' as const, fileContent: json };

    const result = handleRequestImportPuzzle(state, intent);

    expect(result.state).toEqual(state);
    expect(result.events).toEqual([
      {
        kind: 'modal-request',
        modal: { kind: 'confirm-import-puzzle' },
        confirmIntent: { target: 'builder', kind: 'confirm-import-puzzle', fileContent: json },
      },
    ]);
  });

  it('when NOT blank but invalid json → still emits modal-request (guard fires before parse)', () => {
    const state = nonBlankState();
    const json = invalidJson();
    const intent = { target: 'builder' as const, kind: 'request-import-puzzle' as const, fileContent: json };

    const result = handleRequestImportPuzzle(state, intent);

    expect(result.state).toEqual(state);
    expect(result.events).toEqual([
      {
        kind: 'modal-request',
        modal: { kind: 'confirm-import-puzzle' },
        confirmIntent: { target: 'builder', kind: 'confirm-import-puzzle', fileContent: json },
      },
    ]);
  });

  it('imported puzzle.key preserved verbatim from file', () => {
    const state = blankState();
    const json = validIncompleteJson();
    const intent = { target: 'builder' as const, kind: 'request-import-puzzle' as const, fileContent: json };

    const result = handleRequestImportPuzzle(state, intent);

    expect(result.state.puzzle.key).toBe(PuzzleKey.try(VALID_UUID));
  });

  it('emits no "download" / "clear-storage" / "load-progress" events on import', () => {
    const state = blankState();
    const json = validIncompleteJson();
    const intent = { target: 'builder' as const, kind: 'request-import-puzzle' as const, fileContent: json };

    const result = handleRequestImportPuzzle(state, intent);

    expect(result.events).toHaveLength(0);
    expect(result.events.some((e) => e.kind === 'download')).toBe(false);
    expect(result.events.some((e) => e.kind === 'clear-builder-storage')).toBe(false);
    expect(result.events.some((e) => e.kind === 'load-player-progress')).toBe(false);
  });
});

describe('confirm-import-puzzle', () => {
  it('unconditionally executes the import (no blank guard)', () => {
    const state = nonBlankState();
    const json = validIncompleteJson();
    const intent = { target: 'builder' as const, kind: 'confirm-import-puzzle' as const, fileContent: json };

    const result = handleConfirmImportPuzzle(state, intent);

    expect(result.state.puzzle.key).toBe(PuzzleKey.try(VALID_UUID));
    expect(result.state.puzzle.gridSize).toBe(GridSize.of(2));
    expect(result.state.mode).toBe('fill');
    expect(result.state.subMode).toEqual({ kind: 'none' });
    expect(result.state.cursor).toBeNull();
    expect(result.events).toEqual([]);
  });

  it('with invalid json emits toast (executes but parse fails)', () => {
    const state = nonBlankState();
    const json = invalidJson();
    const intent = { target: 'builder' as const, kind: 'confirm-import-puzzle' as const, fileContent: json };

    const result = handleConfirmImportPuzzle(state, intent);

    expect(result.state).toEqual(state);
    expect(result.events).toHaveLength(1);
    expect(result.events[0]).toEqual({
      kind: 'toast',
      toastKind: 'error',
      reason: { code: 'import-parse-failures', messages: ['Unknown or missing version.'] },
    });
  });

  it('imports a complete file — displacedClues = []', () => {
    const state = nonBlankState();
    const json = validCompleteJson();
    const intent = { target: 'builder' as const, kind: 'confirm-import-puzzle' as const, fileContent: json };

    const result = handleConfirmImportPuzzle(state, intent);

    expect(result.state.displacedClues).toEqual([]);
    expect(result.state.mode).toBe('fill');
    expect(result.events).toEqual([]);
  });

  it('replaces existing displacedClues even if non-empty pre-import', () => {
    const state = {
      ...nonBlankState(),
      displacedClues: [DisplacedClue.create(rng, 'Existing clue', 'across')],
    };
    const json = validIncompleteJson();
    const intent = { target: 'builder' as const, kind: 'confirm-import-puzzle' as const, fileContent: json };

    const result = handleConfirmImportPuzzle(state, intent);

    expect(result.state.displacedClues).toEqual([]);
  });

  it('incomplete import restores the selection', () => {
    const state = blankState();
    const json = validV3IncompleteJson(['rot-90', 'mirror-diagonal']);
    const intent = { target: 'builder' as const, kind: 'confirm-import-puzzle' as const, fileContent: json };

    const result = handleConfirmImportPuzzle(state, intent);

    expect(result.state.symmetries).toEqual(['rot-90', 'mirror-diagonal']);
  });

  it('v4 import resets the selection to [] (v4 files carry nothing)', () => {
    const state = {
      ...blankState(),
      symmetries: ['rot-180', 'mirror-vertical'] as SymmetryKind[],
    };
    // A genuine v4 file: the v1/v2 schema, no builder section.
    const artifact = JSON.parse(
      serializeIncomplete(state.puzzle, state.displacedClues, []),
    ) as Record<string, unknown>;
    artifact.version = 4;
    delete artifact.builder;
    const json = JSON.stringify(artifact);
    const intent = { target: 'builder' as const, kind: 'confirm-import-puzzle' as const, fileContent: json };

    const result = handleConfirmImportPuzzle(state, intent);

    expect(result.state.symmetries).toEqual([]);
  });

  it('v5 import restores the stored selection (the builder section crosses files)', () => {
    const state = blankState();
    const json = serializeIncomplete(
      state.puzzle,
      state.displacedClues,
      ['rot-90', 'mirror-diagonal'],
    );
    const intent = { target: 'builder' as const, kind: 'confirm-import-puzzle' as const, fileContent: json };

    const result = handleConfirmImportPuzzle(state, intent);

    expect(result.state.symmetries).toEqual(['rot-90', 'mirror-diagonal']);
  });

  it('complete import yields an empty selection', () => {
    const state = {
      ...blankState(),
      symmetries: ['rot-180'] as SymmetryKind[],
    };
    const json = validCompleteJson();
    const intent = { target: 'builder' as const, kind: 'confirm-import-puzzle' as const, fileContent: json };

    const result = handleConfirmImportPuzzle(state, intent);

    expect(result.state.symmetries).toEqual([]);
  });

});

describe('export-incomplete', () => {
  it('emits a single download event', () => {
    const state = blankState();
    const result = handleExportIncomplete(state);

    expect(result.events).toHaveLength(1);
    expect(result.events[0]).toMatchObject({ kind: 'download' });
  });

  it('filename follows Filename.incomplete pattern', () => {
    const state = blankState();
    const result = handleExportIncomplete(state);

    expect(result.events[0]).toMatchObject({
      kind: 'download',
      filename: expect.stringMatching(/^puzzle-[0-9a-f]{8}-incomplete\.json$/),
    });
  });

  it('content matches serializeIncomplete output', () => {
    const state = blankState();
    const result = handleExportIncomplete(state);

    expect(result.events[0]).toMatchObject({
      kind: 'download',
      content: serializeIncomplete(state.puzzle, state.displacedClues, state.symmetries),
    });
  });

  it('state is returned unchanged (no export side effects)', () => {
    const state = blankState();
    const result = handleExportIncomplete(state);

    expect(result.state).toBe(state);
  });

  it('works on blank puzzle (always available)', () => {
    const state = blankState();
    const result = handleExportIncomplete(state);

    expect(result.events[0]).toMatchObject({ kind: 'download' });
  });

  it('works on a partially filled puzzle', () => {
    const state = {
      ...nonBlankState(),
      displacedClues: [DisplacedClue.create(rng, 'Displaced clue', 'across')],
    };
    const result = handleExportIncomplete(state);

    expect(result.events).toHaveLength(1);
    expect(result.events[0]).toMatchObject({
      kind: 'download',
      content: serializeIncomplete(state.puzzle, state.displacedClues, state.symmetries),
    });
  });

  it('exported incomplete content carries the stored selection in the builder section', () => {
    const state = {
      ...blankState(),
      symmetries: ['rot-180', 'mirror-vertical'] as SymmetryKind[],
    };
    const result = handleExportIncomplete(state);

    expect(result.events).toHaveLength(1);
    expect(result.events[0]).toMatchObject({ kind: 'download' });
    const content = (result.events[0] as { kind: 'download'; content: string }).content;
    const artifact = JSON.parse(content) as Record<string, unknown>;
    expect(Object.keys(artifact)).not.toContain('symmetries');
    expect(artifact.builder).toEqual({ symmetries: ['rot-180', 'mirror-vertical'] });
    const parsed = parsePuzzle(content);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.symmetries).toEqual(['rot-180', 'mirror-vertical']);
  });
});

describe('export-complete', () => {
  it('emits download event when puzzle is complete', () => {
    const state = completeState(2);
    const result = handleExportComplete(state);

    expect(result.events).toHaveLength(1);
    expect(result.events[0]).toMatchObject({ kind: 'download' });
  });

  it('filename follows Filename.complete pattern', () => {
    const state = completeState(2);
    const result = handleExportComplete(state);

    expect(result.events[0]).toMatchObject({
      kind: 'download',
      filename: expect.stringMatching(/^puzzle-[0-9a-f]{8}-complete\.json$/),
    });
  });

  it('content matches serializeComplete output', () => {
    const state = completeState(2);
    const result = handleExportComplete(state);

    expect(result.events[0]).toMatchObject({
      kind: 'download',
      content: serializeComplete(state.puzzle),
    });
  });

  it('rejects incomplete puzzle with one toast per violation', () => {
    const state = whiteCanvasState();
    const violations = CompletenessCheck.check(state.puzzle);

    const result = handleExportComplete(state);

    expect(result.events).toHaveLength(violations.length);
    expect(result.events.every((e) => e.kind === 'toast' && e.toastKind === 'error')).toBe(true);
  });

  it('missing-answer-letter violation emits an export-completeness-violation toast fact (row and col)', () => {
    const base = completeState(2);
    const grid = Grid.setCell(base.puzzle.grid, Row.of(0), Col.of(0), Cell.white());
    const state = { ...base, puzzle: Puzzle.withGrid(base.puzzle, grid) };

    const result = handleExportComplete(state);

    expect(result.events).toContainEqual({
      kind: 'toast',
      toastKind: 'error',
      reason: {
        code: 'export-completeness-violation',
        violation: { kind: 'missing-answer-letter', row: 0, col: 0 },
      },
    });
  });

  it('missing-clue violation emits an export-completeness-violation toast fact (word number and direction)', () => {
    const base = completeState(2);
    const words = base.puzzle.words.map((w) =>
      w.number === WordNumber.of(1) && w.key.direction === 'across' ? { ...w, clue: '' } : w,
    );
    const state = { ...base, puzzle: Puzzle.withWords(base.puzzle, words) };

    const result = handleExportComplete(state);

    expect(result.events).toContainEqual({
      kind: 'toast',
      toastKind: 'error',
      reason: {
        code: 'export-completeness-violation',
        violation: { kind: 'missing-clue', wordNumber: 1, direction: 'across' },
      },
    });
  });

  it('multiple violations emit multiple toast events (no download)', () => {
    let state = whiteCanvasState();
    state = withDerivedWords(state);
    const violations = CompletenessCheck.check(state.puzzle);

    const result = handleExportComplete(state);

    expect(result.events).toHaveLength(violations.length);
    expect(result.events.every((e) => e.kind === 'toast' && e.toastKind === 'error')).toBe(true);
    expect(result.events.some((e) => e.kind === 'download')).toBe(false);
  });

  it('state is returned unchanged on both success and failure', () => {
    const complete = completeState(2);
    const success = handleExportComplete(complete);
    expect(success.state).toBe(complete);

    const incomplete = blankState();
    const failure = handleExportComplete(incomplete);
    expect(failure.state).toBe(incomplete);
  });

  it('export-complete on a zero-word (all-black) grid emits the no-words violation toast and no download', () => {
    const state = blankState();

    const result = handleExportComplete(state);

    expect(result.events).toContainEqual({
      kind: 'toast',
      toastKind: 'error',
      reason: {
        code: 'export-completeness-violation',
        violation: { kind: 'no-words' },
      },
    });
    expect(result.events.some((e) => e.kind === 'download')).toBe(false);
  });

  it('works on a complete puzzle with chains (head words non-empty clue, non-heads empty)', () => {
    const state = completeStateWithChain();
    expect(CompletenessCheck.check(state.puzzle)).toHaveLength(0);

    const result = handleExportComplete(state);

    expect(result.events).toHaveLength(1);
    expect(result.events[0]).toMatchObject({ kind: 'download' });
  });

  it('export-complete with displaced clues emits download plus a warning toast listing the count', () => {
    const state = {
      ...completeState(2),
      displacedClues: [
        DisplacedClue.create(rng, 'First displaced', 'across'),
        DisplacedClue.create(rng, 'Second displaced', 'down'),
      ],
    };

    const result = handleExportComplete(state);

    expect(result.events).toHaveLength(2);
    expect(result.events[0]).toMatchObject({ kind: 'download' });
    expect(result.events[1]).toEqual({
      kind: 'toast',
      toastKind: 'warning',
      reason: { code: 'export-displaced-clues', count: 2 },
    });
  });

  it('export-complete with exactly one displaced clue uses the singular form', () => {
    const state = {
      ...completeState(2),
      displacedClues: [DisplacedClue.create(rng, 'Only displaced', 'across')],
    };

    const result = handleExportComplete(state);

    expect(result.events).toHaveLength(2);
    expect(result.events[0]).toMatchObject({ kind: 'download' });
    expect(result.events[1]).toEqual({
      kind: 'toast',
      toastKind: 'warning',
      reason: { code: 'export-displaced-clues', count: 1 },
    });
  });
});

describe('report-import-read-failure', () => {
  it('emits an error toast event, state unchanged', () => {
    const state = blankState();

    const result = handleReportImportReadFailure(state);

    expect(result.events).toEqual([
      { kind: 'toast', toastKind: 'error', reason: { code: 'import-read-failure' } },
    ]);
    expect(result.state).toBe(state);
  });
});

describe('report-pick-failure', () => {
  it('emits an error toast event, state unchanged', () => {
    const state = blankState();

    const result = handleReportPickFailure(state);

    expect(result.events).toEqual([
      { kind: 'toast', toastKind: 'error', reason: { code: 'import-pick-failure' } },
    ]);
    expect(result.state).toBe(state);
  });
});

describe('export/import round-trip', () => {
  it('export-complete output of a gate-passing chained puzzle re-parses cleanly as a complete file', () => {
    const state = completeStateWithChain();

    const result = handleExportComplete(state);

    expect(result.events).toHaveLength(1);
    expect(result.events[0]).toMatchObject({ kind: 'download' });
    const content = (result.events[0] as { kind: 'download'; content: string }).content;
    const parsed = parsePuzzle(content);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.fileType).toBe('complete');
    try {
      expect(parsed.puzzle).toStrictEqual(state.puzzle);
    } catch {
      expect(parsed.puzzle.key).toBe(state.puzzle.key);
      expect(parsed.puzzle.gridSize).toBe(state.puzzle.gridSize);
      expect(parsed.puzzle.title).toBe(state.puzzle.title);
      expect(parsed.puzzle.author).toBe(state.puzzle.author);
      expect(parsed.puzzle.words).toStrictEqual(state.puzzle.words);
      expect(parsed.puzzle.grid).toStrictEqual(state.puzzle.grid);
    }
  });

  it('a non-head clue state is blocked by the gate and its serialized form is rejected by the parser (gate and parser agree)', () => {
    const base = completeStateWithChain();
    const tail = base.puzzle.words.find(
      (w) => w.key.startRow === Row.of(1) && w.key.direction === 'across',
    );
    if (!tail) {
      throw new Error('fixture: expected tail across word');
    }
    const words = base.puzzle.words.map((w) =>
      WordKey.equals(w.key, tail.key) ? { ...w, clue: 'Non-head clue' } : w,
    );
    const state = { ...base, puzzle: Puzzle.withWords(base.puzzle, words) };

    const checkViolations = CompletenessCheck.check(state.puzzle);
    expect(checkViolations.some((v) => v.kind === 'non-head-clue')).toBe(true);

    const result = handleExportComplete(state);

    expect(result.events.some((e) => e.kind === 'download')).toBe(false);
    expect(
      result.events.some(
        (e) =>
          e.kind === 'toast' &&
          e.toastKind === 'error' &&
          e.reason.code === 'export-completeness-violation' &&
          e.reason.violation.kind === 'non-head-clue',
      ),
    ).toBe(true);

    const serialized = serializeComplete(state.puzzle);
    const parsed = parsePuzzle(serialized);
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.failures.some((f) => f.message.includes('not allowed in complete files'))).toBe(true);
  });

  it('export-complete with displaced clues: artifact omits displacedClues and re-parses cleanly, warning toast emitted', () => {
    const state = {
      ...completeState(2),
      displacedClues: [
        DisplacedClue.create(rng, 'First displaced', 'across'),
        DisplacedClue.create(rng, 'Second displaced', 'down'),
      ],
    };

    const result = handleExportComplete(state);

    expect(result.events).toHaveLength(2);
    expect(result.events[0]).toMatchObject({ kind: 'download' });
    expect(result.events[1]).toEqual({
      kind: 'toast',
      toastKind: 'warning',
      reason: { code: 'export-displaced-clues', count: 2 },
    });

    const content = (result.events[0] as { kind: 'download'; content: string }).content;
    const artifact = JSON.parse(content);
    expect('displacedClues' in artifact).toBe(false);

    const parsed = parsePuzzle(content);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.fileType).toBe('complete');
  });
});
