import { describe, expect, it } from 'vitest';
import {
  parsePuzzleShape,
  serializeIncompleteShape,
  serializeCompleteShape,
} from '../../../src/domain/format/v1';
import {
  parsePuzzle,
  serializeIncomplete,
  serializeComplete,
  Filename,
} from '../../../src/domain/format/v1Json';
import * as v1JsonModule from '../../../src/domain/format/v1Json';
import { PuzzleKey } from '../../../src/domain/puzzle/PuzzleKey';
import { Puzzle } from '../../../src/domain/puzzle/Puzzle';
import { Title } from '../../../src/domain/puzzle/Title';
import { Author } from '../../../src/domain/puzzle/Author';
import { GridSize } from '../../../src/domain/grid/GridSize';
import { Grid } from '../../../src/domain/grid/Grid';
import { Cell } from '../../../src/domain/grid/Cell';
import { Letter } from '../../../src/domain/letter/Letter';
import { Row } from '../../../src/domain/grid/Row';
import { Col } from '../../../src/domain/grid/Col';
import { WordNumber } from '../../../src/domain/word/WordNumber';
import { WordLength } from '../../../src/domain/word/WordLength';
import type { Word } from '../../../src/domain/word/Word';
import type { Direction } from '../../../src/domain/word/Direction';
import type { DisplacedClue } from '../../../src/domain/builder/DisplacedClue';
import type { SymmetryKind } from '../../../src/domain/grid/Symmetry';
import { SeededRng } from '../../fakes/SeededRng';

const VALID_UUID = '00000000-0000-4000-8000-000000000000';
const UUID_A = '01234567-89ab-4def-89ab-0123456789ab';
const UUID_B = '01234567-89ab-4def-89ab-0123456789cd';

function makeKey() {
  return PuzzleKey.generate(new SeededRng(42));
}

type CellJson = {
  black: boolean;
  puzzleLetter: string | null;
  spaceRight: boolean;
  spaceBottom: boolean;
  hyphenRight: boolean;
  hyphenBottom: boolean;
  [key: string]: unknown;
};

function makeCell(
  black: boolean,
  letter: string | null = null,
  marker: Partial<Omit<CellJson, 'black' | 'puzzleLetter'>> = {},
): CellJson {
  return {
    black,
    puzzleLetter: letter,
    spaceRight: false,
    spaceBottom: false,
    hyphenRight: false,
    hyphenBottom: false,
    ...marker,
  };
}

function makeWord(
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

function makeValidIncomplete() {
  return {
    version: 1,
    type: 'incomplete' as const,
    key: VALID_UUID,
    gridSize: 2,
    title: 'Title',
    author: 'Author',
    grid: [
      [makeCell(false), makeCell(false)],
      [makeCell(true), makeCell(true)],
    ],
    words: [makeWord(0, 0, 'across', 2, '')],
    displacedClues: [] as { id: string; clue: string; direction: Direction }[],
  };
}

function makeValidComplete() {
  return {
    version: 1,
    type: 'complete' as const,
    key: VALID_UUID,
    gridSize: 2,
    title: 'Title',
    author: 'Author',
    grid: [
      [makeCell(false, 'A'), makeCell(false, 'B')],
      [makeCell(true), makeCell(true)],
    ],
    words: [makeWord(0, 0, 'across', 2, 'Head clue')],
  };
}

function makeValidV3Incomplete(symmetries: SymmetryKind[]) {
  const data = makeValidIncomplete() as Record<string, unknown>;
  data.version = 3;
  data.symmetries = symmetries;
  return data;
}

function makeValidV3Complete() {
  const data = makeValidComplete() as Record<string, unknown>;
  data.version = 3;
  return data;
}

function makeValidV5Incomplete(symmetries: SymmetryKind[]) {
  const data = makeValidIncomplete() as Record<string, unknown>;
  data.version = 5;
  data.builder = { symmetries };
  return data;
}

function makeValidV5Complete() {
  const data = makeValidComplete() as Record<string, unknown>;
  data.version = 5;
  return data;
}

function setAnswerLetterOrNull(cell: ReturnType<typeof Cell.white>, letter: string | null) {
  return letter === null ? cell : Cell.setAnswerLetter(cell, Letter.try(letter));
}

function buildPuzzle(
  type: 'incomplete' | 'complete',
  letters: [string | null, string | null],
  clue: string,
): Puzzle {
  const size = GridSize.of(2);
  const key = PuzzleKey.try(VALID_UUID)!;
  let p = Puzzle.blank(size, key);
  let grid = p.grid;
  grid = Grid.setCell(grid, Row.of(0), Col.of(0), setAnswerLetterOrNull(Cell.white(), letters[0]));
  grid = Grid.setCell(grid, Row.of(0), Col.of(1), setAnswerLetterOrNull(Cell.white(), letters[1]));
  grid = Grid.setCell(grid, Row.of(1), Col.of(0), Cell.black());
  grid = Grid.setCell(grid, Row.of(1), Col.of(1), Cell.black());
  p = Puzzle.withGrid(p, grid);
  const word: Word = {
    key: { startRow: Row.of(0), startCol: Col.of(0), direction: 'across' },
    number: WordNumber.of(1),
    length: WordLength.of(2),
    clue,
    nextWord: null,
  };
  p = Puzzle.withWords(p, [word]);
  p = Puzzle.withMetadata(p, Title.of('Title'), Author.of('Author'));
  return p;
}

function makeChainFixture(
  version: 1 | 2 | 4,
  boundary: 'empty' | 'hyphen' = 'empty',
  direction: 'across' | 'down' = 'across',
) {
  const marker: Partial<CellJson> =
    boundary === 'hyphen'
      ? direction === 'across'
        ? { hyphenRight: true }
        : { hyphenBottom: true }
      : {};

  if (direction === 'across') {
    const size = 6;
    const grid: CellJson[][] = [];
    for (let r = 0; r < size; r++) {
      const row: CellJson[] = [];
      for (let c = 0; c < size; c++) {
        row.push(makeCell(true));
      }
      grid.push(row);
    }
    for (let c = 0; c < 3; c++) {
      grid[0]![c] = makeCell(false);
    }
    grid[0]![3] = makeCell(true);
    for (let c = 4; c < 6; c++) {
      grid[0]![c] = makeCell(false);
    }
    if (boundary === 'hyphen') {
      grid[0]![2] = { ...grid[0]![2]!, ...marker };
    }

    return {
      version,
      type: 'incomplete' as const,
      key: VALID_UUID,
      gridSize: size,
      title: 'Title',
      author: 'Author',
      grid,
      words: [
        makeWord(0, 0, 'across', 3, '', { startRow: 0, startCol: 4, direction: 'across' }),
        makeWord(0, 4, 'across', 2, ''),
      ],
      displacedClues: [],
    };
  }

  const size = 5;
  const grid: CellJson[][] = [];
  for (let r = 0; r < size; r++) {
    const row: CellJson[] = [];
    for (let c = 0; c < size; c++) {
      row.push(makeCell(true));
    }
    grid.push(row);
  }
  for (let r = 0; r < 2; r++) {
    grid[r]![0] = makeCell(false);
  }
  grid[2]![0] = makeCell(true);
  for (let r = 3; r < 5; r++) {
    grid[r]![0] = makeCell(false);
  }
  if (boundary === 'hyphen') {
    grid[1]![0] = { ...grid[1]![0]!, ...marker };
  }

  return {
    version,
    type: 'incomplete' as const,
    key: VALID_UUID,
    gridSize: size,
    title: 'Title',
    author: 'Author',
    grid,
    words: [
      makeWord(0, 0, 'down', 2, '', { startRow: 3, startCol: 0, direction: 'down' }),
      makeWord(3, 0, 'down', 2, ''),
    ],
    displacedClues: [],
  };
}

describe('parsePuzzle', () => {
  it('parses a minimal valid incomplete file with ok: true', () => {
    const input = JSON.stringify(makeValidIncomplete());
    const result = parsePuzzle(input);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.fileType).toBe('incomplete');
    expect(result.puzzle.key).toBe(PuzzleKey.try(VALID_UUID));
    expect(result.puzzle.gridSize).toBe(GridSize.of(2));
    expect(result.displacedClues).toEqual([]);
  });

  it('parses a minimal valid complete file with ok: true and empty displacedClues', () => {
    const input = JSON.stringify(makeValidComplete());
    const result = parsePuzzle(input);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.fileType).toBe('complete');
    expect(result.displacedClues).toEqual([]);
    expect(result.puzzle.words).toHaveLength(1);
    expect(result.puzzle.words[0]!.clue).toBe('Head clue');
  });

  it('parsePuzzle rejects unknown version 6', () => {
    const data = makeValidIncomplete();
    data.version = 6;
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain('Unknown or missing version.');
  });

  it('rejects unknown type', () => {
    const data = makeValidIncomplete();
    (data as { type: string }).type = 'legacy';
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain('Unknown or missing file type.');
  });

  it('rejects invalid (non-UUID) key', () => {
    const data = makeValidIncomplete();
    data.key = 'not-a-uuid';
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain('Invalid puzzle key (must be a UUID v4).');
  });

  it('rejects gridSize out of range', () => {
    const data = makeValidIncomplete();
    data.gridSize = 26;
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain(
      'Grid size must be an integer between 2 and 25.',
    );
  });

  it('rejects malformed JSON', () => {
    const result = parsePuzzle('{not json');

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain('File is not valid JSON.');
  });

  it('rejects grid with wrong row count', () => {
    const data = makeValidIncomplete();
    data.grid = [data.grid[0]!];
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
  });

  it('rejects grid with wrong column count in a row', () => {
    const data = makeValidIncomplete();
    data.grid = [[data.grid[0]![0]!], [data.grid[1]![0]!]];
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
  });

  it('rejects a cell with unknown field "letter" (strict)', () => {
    const data = makeValidIncomplete();
    data.grid[0]![0] = { ...data.grid[0]![0]!, letter: 'A' };
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain(
      'Cell at row 0, col 0 has unknown field "letter".',
    );
  });

  it('rejects a cell with unknown extra field (strict)', () => {
    const data = makeValidIncomplete();
    data.grid[0]![0] = { ...data.grid[0]![0]!, extra: true };
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain(
      'Cell at row 0, col 0 has unknown field "extra".',
    );
  });

  it('rejects complete file with null puzzleLetter on a white cell', () => {
    const data = makeValidComplete();
    data.grid[0]![0] = makeCell(false, null);
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain(
      'White cell at row 0, col 0 is missing puzzleLetter (complete files require it).',
    );
  });

  it('rejects complete file with a non-empty clue on a non-head chain word', () => {
    const data = makeValidComplete();
    data.gridSize = 5;
    data.grid = [
      [makeCell(false, 'A'), makeCell(false, 'B'), makeCell(true), makeCell(false, 'C'), makeCell(false, 'D')],
      [makeCell(true), makeCell(true), makeCell(true), makeCell(true), makeCell(true)],
      [makeCell(true), makeCell(true), makeCell(true), makeCell(true), makeCell(true)],
      [makeCell(true), makeCell(true), makeCell(true), makeCell(true), makeCell(true)],
      [makeCell(true), makeCell(true), makeCell(true), makeCell(true), makeCell(true)],
    ];
    data.words = [
      makeWord(0, 0, 'across', 2, 'Head clue', { startRow: 0, startCol: 3, direction: 'across' }),
      makeWord(0, 3, 'across', 2, 'Bad clue'),
    ];
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain(
      'Word 2 across is a non-head chain word with a non-empty clue (not allowed in complete files).',
    );
  });

  it('rejects complete file with empty clue on a chain head', () => {
    const data = makeValidComplete();
    data.words[0] = { ...data.words[0]!, clue: '   ' };
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain(
      'Word 1 across (chain head) is missing a clue.',
    );
  });

  it('rejects complete file whose words array is empty', () => {
    const data = makeValidComplete();
    data.grid = [
      [makeCell(true), makeCell(true)],
      [makeCell(true), makeCell(true)],
    ];
    data.words = [];
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toStrictEqual([
      'A complete puzzle must contain at least one word.',
    ]);
  });

  it('incomplete file accepts empty clues on heads and non-heads', () => {
    const data = makeValidIncomplete();
    data.gridSize = 5;
    data.grid = [
      [makeCell(false), makeCell(false), makeCell(true), makeCell(false), makeCell(false)],
      [makeCell(true), makeCell(true), makeCell(true), makeCell(true), makeCell(true)],
      [makeCell(true), makeCell(true), makeCell(true), makeCell(true), makeCell(true)],
      [makeCell(true), makeCell(true), makeCell(true), makeCell(true), makeCell(true)],
      [makeCell(true), makeCell(true), makeCell(true), makeCell(true), makeCell(true)],
    ];
    data.words = [
      makeWord(0, 0, 'across', 2, '', { startRow: 0, startCol: 3, direction: 'across' }),
      makeWord(0, 3, 'across', 2, 'non-head clue'),
    ];
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(true);
  });

  it('rejects word with unknown field (strict)', () => {
    const data = makeValidIncomplete();
    (data.words[0] as { unknown?: boolean }).unknown = true;
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain(
      'Word 0 has unknown field "unknown".',
    );
  });

  it('rejects word with length < 2', () => {
    const data = makeValidIncomplete();
    data.words[0] = { ...data.words[0]!, length: 1 };
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures[0]!.message).toMatch(/Word 0:/);
  });

  it('rejects word with dangling nextWord reference', () => {
    const data = makeValidIncomplete();
    data.words[0] = { ...data.words[0]!, nextWord: { startRow: 1, startCol: 0, direction: 'across' } };
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain(
      'Word 0 has a dangling nextWord reference.',
    );
  });

  it('rejects word list whose start positions do not match grid-derived words', () => {
    const data = makeValidIncomplete();
    data.words[0] = makeWord(1, 0, 'across', 2, '');
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain(
      'Word 0 does not correspond to a maximal white run in the grid.',
    );
  });

  it('rejects word whose length differs from the grid-derived length', () => {
    const data = makeValidIncomplete();
    data.words[0] = { ...data.words[0]!, length: 99 };
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures[0]!.message).toMatch(/length/);
  });

  it('rejects word carrying a number field (number dropped from v1 format, strict)', () => {
    const data = makeValidIncomplete();
    (data.words[0] as Record<string, unknown>).number = 42;
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.some(f => /number/.test(f.message))).toBe(true);
  });

  it('rejects cycle in nextWord links (ChainValidation)', () => {
    const data = makeValidIncomplete();
    data.gridSize = 5;
    data.grid = [
      [makeCell(false), makeCell(false), makeCell(true), makeCell(false), makeCell(false)],
      [makeCell(true), makeCell(true), makeCell(true), makeCell(true), makeCell(true)],
      [makeCell(true), makeCell(true), makeCell(true), makeCell(true), makeCell(true)],
      [makeCell(true), makeCell(true), makeCell(true), makeCell(true), makeCell(true)],
      [makeCell(true), makeCell(true), makeCell(true), makeCell(true), makeCell(true)],
    ];
    data.words = [
      makeWord(0, 0, 'across', 2, '', { startRow: 0, startCol: 3, direction: 'across' }),
      makeWord(0, 3, 'across', 2, '', { startRow: 0, startCol: 0, direction: 'across' }),
    ];
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain('Chain validation failed: cycle detected.');
  });

  it('rejects branch in nextWord links', () => {
    const data = makeValidIncomplete();
    data.gridSize = 5;
    data.grid = [
      [makeCell(false), makeCell(false), makeCell(true), makeCell(false), makeCell(false)],
      [makeCell(true), makeCell(true), makeCell(true), makeCell(true), makeCell(true)],
      [makeCell(false), makeCell(false), makeCell(true), makeCell(true), makeCell(true)],
      [makeCell(true), makeCell(true), makeCell(true), makeCell(true), makeCell(true)],
      [makeCell(true), makeCell(true), makeCell(true), makeCell(true), makeCell(true)],
    ];
    data.words = [
      makeWord(0, 0, 'across', 2, '', { startRow: 0, startCol: 3, direction: 'across' }),
      makeWord(0, 3, 'across', 2, '', null),
      makeWord(2, 0, 'across', 2, '', { startRow: 0, startCol: 3, direction: 'across' }),
    ];
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain('Chain validation failed: branch detected.');
  });

  it('rejects displacedClues with duplicate id', () => {
    const data = makeValidIncomplete();
    data.displacedClues = [
      { id: UUID_A, clue: 'First', direction: 'across' },
      { id: UUID_A, clue: 'Second', direction: 'down' },
    ];
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain(
      `Duplicate displacedClue id: ${UUID_A}.`,
    );
  });

  it('rejects displacedClues with malformed entry (missing direction)', () => {
    const data = makeValidIncomplete();
    data.displacedClues = [{ id: UUID_A, clue: 'Clue' }] as typeof data.displacedClues;
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain('displacedClues is malformed.');
  });

  it('rejects displacedClues with a non-UUID id', () => {
    const data = makeValidIncomplete();
    data.displacedClues = [{ id: 'not-a-uuid', clue: 'Clue', direction: 'across' }];
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain(
      'displacedClue id is not a valid UUID v4: not-a-uuid.',
    );
  });

  it('rejects displacedClues with an id that is raw 32-hex (legacy non-UUID format)', () => {
    const data = makeValidIncomplete();
    data.displacedClues = [{ id: 'ab'.repeat(16), clue: 'Clue', direction: 'across' }];
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain(
      `displacedClue id is not a valid UUID v4: ${'ab'.repeat(16)}.`,
    );
  });

  it('rejects complete file that includes displacedClues', () => {
    const data = makeValidComplete() as Record<string, unknown>;
    data.displacedClues = [{ id: UUID_A, clue: 'Clue', direction: 'across' }];
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain(
      'Complete puzzles must not include displacedClues.',
    );
  });

  it('rejects top-level extra field (strict)', () => {
    const data = makeValidIncomplete() as Record<string, unknown>;
    data.extra = 'surprise';
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain(
      'Unknown top-level field "extra".',
    );
  });

  it('parsePuzzle accepts version 2 files', () => {
    const data = makeValidIncomplete();
    data.version = 2;
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.fileType).toBe('incomplete');
    expect(result.puzzle.key).toBe(PuzzleKey.try(VALID_UUID));
  });

  it('v4 incomplete parses with symmetries: [] (v4 is the v1/v2 schema again)', () => {
    const data = makeValidIncomplete() as Record<string, unknown>;
    data.version = 4;
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.fileType).toBe('incomplete');
    expect(result.puzzle.key).toBe(PuzzleKey.try(VALID_UUID));
    expect(result.symmetries).toEqual([]);
  });

  it('v4 complete parses with symmetries: []', () => {
    const data = makeValidComplete() as Record<string, unknown>;
    data.version = 4;
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.fileType).toBe('complete');
    expect(result.symmetries).toEqual([]);
  });

  it('symmetries on a v4 file fails as an unknown top-level field', () => {
    const data = makeValidIncomplete() as Record<string, unknown>;
    data.version = 4;
    data.symmetries = ['rot-180'];
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain(
      'Unknown top-level field "symmetries".',
    );
  });

  it('v4 files keep the v2 boundary rule (no v1 chain normalization)', () => {
    const data = makeChainFixture(4, 'empty', 'across');
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const cell = Grid.cellAt(result.puzzle.grid, Row.of(0), Col.of(2));
    expect(cell.marker.right).toBe('none');
  });

  it('v5 incomplete parses with the selection from the builder section (order preserved)', () => {
    const data = makeValidV5Incomplete(['mirror-vertical', 'rot-180']);
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.fileType).toBe('incomplete');
    expect(result.puzzle.key).toBe(PuzzleKey.try(VALID_UUID));
    expect(result.symmetries).toEqual(['mirror-vertical', 'rot-180']);
  });

  it('v5 incomplete with an empty builder selection parses to []', () => {
    const data = makeValidV5Incomplete([]);
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.symmetries).toEqual([]);
  });

  it('v5 complete parses with symmetries: []', () => {
    const data = makeValidV5Complete();
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.fileType).toBe('complete');
    expect(result.symmetries).toEqual([]);
  });

  it('a builder section on a v5 complete file fails', () => {
    const data = makeValidV5Complete();
    data.builder = { symmetries: ['rot-180'] };
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain(
      'Complete puzzles must not include a builder section.',
    );
  });

  it('a builder section on a v1, v2, v3, or v4 file fails as an unknown top-level field', () => {
    for (const version of [1, 2, 3, 4] as const) {
      const data = makeValidIncomplete() as Record<string, unknown>;
      data.version = version;
      if (version === 3) data.symmetries = [];
      data.builder = { symmetries: ['rot-180'] };
      const result = parsePuzzle(JSON.stringify(data));

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.failures.map((f) => f.message)).toContain(
        'Unknown top-level field "builder".',
      );
    }
  });

  it('a missing builder section on a v5 incomplete file fails', () => {
    const data = makeValidIncomplete() as Record<string, unknown>;
    data.version = 5;
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain('builder is malformed.');
  });

  it('a non-object builder section on a v5 incomplete file fails', () => {
    const data = makeValidIncomplete() as Record<string, unknown>;
    data.version = 5;
    data.builder = ['rot-180'];
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain('builder is malformed.');
  });

  it('an unknown key inside the builder section fails', () => {
    const data = makeValidV5Incomplete([]);
    data.builder = { symmetries: [], mode: 'design' };
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain(
      'builder has unknown field "mode".',
    );
  });

  it('missing symmetries inside the builder section fails', () => {
    const data = makeValidIncomplete() as Record<string, unknown>;
    data.version = 5;
    data.builder = {};
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain('symmetries is malformed.');
  });

  it('an unknown symmetry kind inside the builder section fails', () => {
    const data = makeValidV5Incomplete(['rot-45' as SymmetryKind]);
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain('symmetries is malformed.');
  });

  it('a duplicate symmetry kind inside the builder section fails', () => {
    const data = makeValidV5Incomplete(['rot-180', 'rot-180']);
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain('Duplicate symmetry kind: "rot-180".');
  });

  it('v3 incomplete round-trips symmetries (order preserved)', () => {
    const selection: SymmetryKind[] = ['mirror-vertical', 'rot-180'];
    const data = makeValidV3Incomplete(selection);
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.fileType).toBe('incomplete');
    expect(result.symmetries).toEqual(['mirror-vertical', 'rot-180']);
  });

  it('missing symmetries on a v3 incomplete file fails', () => {
    const data = makeValidIncomplete() as Record<string, unknown>;
    data.version = 3;
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain('symmetries is malformed.');
  });

  it('an unknown symmetry kind fails', () => {
    const data = makeValidV3Incomplete(['rot-45' as SymmetryKind]);
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain('symmetries is malformed.');
  });

  it('a duplicate symmetry kind fails', () => {
    const data = makeValidV3Incomplete(['rot-180', 'rot-180']);
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain('Duplicate symmetry kind: "rot-180".');
  });

  it('symmetries on a v3 complete file fails', () => {
    const data = makeValidV3Complete();
    data.symmetries = ['rot-180'];
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain(
      'Complete puzzles must not include symmetries.',
    );
  });

  it('symmetries on a v1 or v2 file fails as an unknown top-level field', () => {
    for (const version of [1, 2] as const) {
      const data = makeValidIncomplete() as Record<string, unknown>;
      data.version = version;
      data.symmetries = ['rot-180'];
      const result = parsePuzzle(JSON.stringify(data));

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.failures.map((f) => f.message)).toContain(
        'Unknown top-level field "symmetries".',
      );
    }
  });

  it('v1 chain with unmarked boundary is normalized to a space marker', () => {
    const data = makeChainFixture(1, 'empty', 'across');
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const cell = Grid.cellAt(result.puzzle.grid, Row.of(0), Col.of(2));
    expect(cell.marker.right).toBe('space');
  });

  it('v1 chain with unmarked down-word boundary normalizes the bottom pair', () => {
    const data = makeChainFixture(1, 'empty', 'down');
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const cell = Grid.cellAt(result.puzzle.grid, Row.of(1), Col.of(0));
    expect(cell.marker.bottom).toBe('space');
  });

  it('v1 chain with hyphen boundary marker is preserved', () => {
    const data = makeChainFixture(1, 'hyphen', 'across');
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const cell = Grid.cellAt(result.puzzle.grid, Row.of(0), Col.of(2));
    expect(cell.marker.right).toBe('hyphen');
  });

  it('v2 chain with unmarked boundary is preserved as no separator', () => {
    const data = makeChainFixture(2, 'empty', 'across');
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const cell = Grid.cellAt(result.puzzle.grid, Row.of(0), Col.of(2));
    expect(cell.marker.right).toBe('none');
  });

  it('rejects a cell with conflicting right markers', () => {
    const data = makeValidIncomplete();
    data.grid[0]![0] = makeCell(false, null, { spaceRight: true, hyphenRight: true });
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain(
      'Cell (0, 0) has conflicting right markers.',
    );
  });

  it('rejects a cell with conflicting bottom markers', () => {
    const data = makeValidIncomplete();
    data.grid[0]![0] = makeCell(false, null, { spaceBottom: true, hyphenBottom: true });
    const result = parsePuzzle(JSON.stringify(data));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((f) => f.message)).toContain(
      'Cell (0, 0) has conflicting bottom markers.',
    );
  });
});

describe('serializeIncomplete', () => {
  it('serializeIncomplete produces exactly the field set specified in architecture.md §10 (JSON shape) — version 5, builder section, no top-level symmetries', () => {
    const p = buildPuzzle('incomplete', [null, null], '');
    const displaced = [{ id: UUID_A, clue: 'Displaced clue', direction: 'across' as Direction }] as DisplacedClue[];
    const json = serializeIncomplete(p, displaced, ['rot-180']);
    const artifact = JSON.parse(json) as Record<string, unknown>;
    expect(artifact.version).toBe(5);
    expect(Object.keys(artifact)).not.toContain('symmetries');
    expect('symmetries' in artifact).toBe(false);
    expect(artifact.builder).toEqual({ symmetries: ['rot-180'] });
    const result = parsePuzzle(json);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.fileType).toBe('incomplete');
    expect(result.displacedClues).toHaveLength(1);
    expect(result.displacedClues[0]!.clue).toBe('Displaced clue');
    expect(result.symmetries).toEqual(['rot-180']);
  });

  it('round-trip: serializeIncomplete then parsePuzzle returns the same Puzzle key, gridSize, and displacedClue texts', () => {
    const key = makeKey();
    const size = GridSize.of(2);
    let p = Puzzle.blank(size, key);
    let grid = p.grid;
    grid = Grid.setCell(grid, Row.of(0), Col.of(0), Cell.white());
    grid = Grid.setCell(grid, Row.of(0), Col.of(1), Cell.setAnswerLetter(Cell.white(), Letter.try('A')));
    grid = Grid.setCell(grid, Row.of(1), Col.of(0), Cell.black());
    grid = Grid.setCell(grid, Row.of(1), Col.of(1), Cell.black());
    p = Puzzle.withGrid(p, grid);
    const word: Word = {
      key: { startRow: Row.of(0), startCol: Col.of(0), direction: 'across' },
      number: WordNumber.of(1),
      length: WordLength.of(2),
      clue: '',
      nextWord: null,
    };
    p = Puzzle.withWords(p, [word]);
    p = Puzzle.withMetadata(p, Title.of('My Title'), Author.of('My Author'));

    const displaced = [
      { id: UUID_A, clue: 'First displaced', direction: 'across' as Direction },
      { id: UUID_B, clue: 'Second displaced', direction: 'down' as Direction },
    ] as DisplacedClue[];
    const json = serializeIncomplete(p, displaced, ['mirror-vertical', 'rot-180']);
    const result = parsePuzzle(json);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.puzzle.key).toBe(key);
    expect(result.puzzle.gridSize).toBe(size);
    expect(result.displacedClues.map((d) => d.clue)).toEqual(['First displaced', 'Second displaced']);
    expect(result.symmetries).toEqual(['mirror-vertical', 'rot-180']);
  });

  it('serializeIncomplete writes version 5', () => {
    const p = buildPuzzle('incomplete', [null, null], '');
    const json = serializeIncomplete(p, [], []);

    expect(JSON.parse(json).version).toBe(5);
  });

  it('round trip: v2 no-separator boundary survives serialize → parse', () => {
    const parsed = parsePuzzle(JSON.stringify(makeChainFixture(2, 'empty', 'across')));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const json = serializeIncomplete(parsed.puzzle, parsed.displacedClues, parsed.symmetries);
    const roundTrip = parsePuzzle(json);
    expect(roundTrip.ok).toBe(true);
    if (!roundTrip.ok) return;

    const cell = Grid.cellAt(roundTrip.puzzle.grid, Row.of(0), Col.of(2));
    expect(cell.marker.right).toBe('none');
  });
});

describe('serializeComplete', () => {
  it('serializeComplete produces exactly the field set specified in architecture.md §10 (JSON shape) — no displacedClues, no symmetries, no builder section', () => {
    const p = buildPuzzle('complete', ['A', 'B'], 'Head clue');
    const json = serializeComplete(p);
    const parsed = JSON.parse(json);

    expect(parsed.type).toBe('complete');
    expect(parsed.version).toBe(5);
    expect(parsed).not.toHaveProperty('displacedClues');
    expect(parsed).not.toHaveProperty('symmetries');
    expect(parsed).not.toHaveProperty('builder');
    const result = parsePuzzle(json);
    expect(result.ok).toBe(true);
  });

  it('round-trip: serializeComplete then parsePuzzle returns the same Puzzle key, grid letters, and clues', () => {
    const p = buildPuzzle('complete', ['C', 'D'], 'Round clue');
    const json = serializeComplete(p);
    const result = parsePuzzle(json);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.puzzle.key).toBe(PuzzleKey.try(VALID_UUID));
    expect(Grid.cellAt(result.puzzle.grid, Row.of(0), Col.of(0)).answerLetter).toBe(Letter.try('C'));
    expect(Grid.cellAt(result.puzzle.grid, Row.of(0), Col.of(1)).answerLetter).toBe(Letter.try('D'));
    expect(result.puzzle.words[0]!.clue).toBe('Round clue');
  });
});

describe('Filename', () => {
  it('Filename.incomplete(key) returns puzzle-<first8>-incomplete.json', () => {
    const key = PuzzleKey.try('12345678-1234-4123-8123-123456789abc')!;
    expect(Filename.incomplete(key)).toBe('puzzle-12345678-incomplete.json');
  });

  it('Filename.complete(key) returns puzzle-<first8>-complete.json', () => {
    const key = PuzzleKey.try('abcdef01-2345-4567-89ab-cdef01234567')!;
    expect(Filename.complete(key)).toBe('puzzle-abcdef01-complete.json');
  });
});

describe('parsePuzzleShape', () => {
  it('parsePuzzleShape accepts an already-parsed object (not a JSON string)', () => {
    const jsonString = JSON.stringify(makeValidIncomplete());
    expect(parsePuzzleShape(JSON.parse(jsonString))).toEqual(parsePuzzle(jsonString));
  });

  it('parsePuzzleShape rejects non-objects with the same failures as parsePuzzle', () => {
    const values: unknown[] = [null, [], 'hello', 42];
    for (const v of values) {
      const shapeResult = parsePuzzleShape(v);
      const stringResult = parsePuzzle(JSON.stringify(v));

      expect(shapeResult.ok).toBe(false);
      expect(stringResult.ok).toBe(false);
      if (!shapeResult.ok && !stringResult.ok) {
        expect(shapeResult.failures).toEqual(stringResult.failures);
      }
    }
  });

  it('parsePuzzleShape byte-equivalent rejection: rejects hostile top-level extras identically', () => {
    const obj = makeValidIncomplete() as Record<string, unknown>;
    obj.extra = 'surprise';

    const shapeResult = parsePuzzleShape(obj);
    const stringResult = parsePuzzle(JSON.stringify(obj));

    expect(shapeResult.ok).toBe(false);
    expect(stringResult.ok).toBe(false);
    if (!shapeResult.ok && !stringResult.ok) {
      expect(shapeResult.failures).toEqual(stringResult.failures);
    }
  });
});

describe('serialize shape functions', () => {
  it('serializeIncompleteShape returns an object whose JSON.stringify matches serializeIncomplete byte-for-byte', () => {
    const p = buildPuzzle('incomplete', [null, null], '');
    const displaced = [
      { id: UUID_A, clue: 'Displaced clue', direction: 'across' as Direction },
    ] as DisplacedClue[];

    const shape = serializeIncompleteShape(p, displaced, ['rot-180']);
    expect(JSON.stringify(shape, null, 0)).toBe(serializeIncomplete(p, displaced, ['rot-180']));
  });

  it('serializeCompleteShape returns an object whose JSON.stringify matches serializeComplete byte-for-byte', () => {
    const p = buildPuzzle('complete', ['A', 'B'], 'Head clue');

    const shape = serializeCompleteShape(p);
    expect(JSON.stringify(shape, null, 0)).toBe(serializeComplete(p));
  });

  it('serializeCompleteShape writes version 5 and omits symmetries and the builder section', () => {
    const p = buildPuzzle('complete', ['A', 'B'], 'Head clue');

    const shape = serializeCompleteShape(p) as Record<string, unknown>;
    expect(shape.version).toBe(5);
    expect('symmetries' in shape).toBe(false);
    expect('builder' in shape).toBe(false);
  });

  it('serializeIncompleteShape omits no fields that serializeIncomplete emits', () => {
    const p = buildPuzzle('incomplete', [null, null], '');
    const displaced = [{ id: UUID_A, clue: 'DC', direction: 'across' as Direction }] as DisplacedClue[];

    const shape = serializeIncompleteShape(p, displaced, ['rot-180']);
    const parsed = JSON.parse(serializeIncomplete(p, displaced, ['rot-180']));
    expect(shape).toEqual(parsed);
  });
});

describe('v1Json public surface', () => {
  it('v1Json exports parsePuzzle, serializeIncomplete, serializeComplete, Filename', () => {
    expect(typeof v1JsonModule.parsePuzzle).toBe('function');
    expect(typeof v1JsonModule.serializeIncomplete).toBe('function');
    expect(typeof v1JsonModule.serializeComplete).toBe('function');
    expect(typeof v1JsonModule.Filename.incomplete).toBe('function');
    expect(typeof v1JsonModule.Filename.complete).toBe('function');
  });
});
