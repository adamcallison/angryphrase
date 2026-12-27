import type { Puzzle } from '../puzzle/Puzzle';
import { Title } from '../puzzle/Title';
import { Author } from '../puzzle/Author';
import { PuzzleKey } from '../puzzle/PuzzleKey';
import { CompletenessCheck } from '../puzzle/CompletenessCheck';
import { GridSize } from '../grid/GridSize';
import { Row } from '../grid/Row';
import { Col } from '../grid/Col';
import { Grid } from '../grid/Grid';
import { Cell } from '../grid/Cell';
import type { CellMarker as CellMarkerType } from '../grid/CellMarker';
import { WordKey } from '../word/WordKey';
import { WordLength } from '../word/WordLength';
import { Direction } from '../word/Direction';
import type { DerivedWord } from '../word/DerivedWord';
import type { Word } from '../word/Word';
import { WordDerivation } from '../word/WordDerivation';
import { Numbering } from '../word/Numbering';
import { WordMap } from '../word/WordMap';
import { ChainValidation } from '../chain/ChainValidation';
import { ChainMarker } from '../chain/ChainMarker';
import { Letter } from '../letter/Letter';
import type { DisplacedClue } from '../builder/DisplacedClue';
import { DisplacedClueId } from '../builder/DisplacedClueId';
import { Symmetry } from '../grid/Symmetry';
import type { SymmetryKind } from '../grid/Symmetry';

export type PuzzleFileType = 'incomplete' | 'complete';

export type ParseFailure = {
  message: string;
};

function markerFromJson(
  spaceRight: boolean,
  spaceBottom: boolean,
  hyphenRight: boolean,
  hyphenBottom: boolean,
  r: number,
  c: number,
  failures: ParseFailure[],
): CellMarkerType | null {
  const axes = [
    { axis: 'right' as const, space: spaceRight, hyphen: hyphenRight },
    { axis: 'bottom' as const, space: spaceBottom, hyphen: hyphenBottom },
  ];
  for (const { axis, space, hyphen } of axes) {
    if (space && hyphen) {
      failures.push({ message: `Cell (${r}, ${c}) has conflicting ${axis} markers.` });
      return null;
    }
  }
  return {
    right: spaceRight ? 'space' : hyphenRight ? 'hyphen' : 'none',
    bottom: spaceBottom ? 'space' : hyphenBottom ? 'hyphen' : 'none',
  };
}

function markerToJson(marker: CellMarkerType): {
  spaceRight: boolean;
  spaceBottom: boolean;
  hyphenRight: boolean;
  hyphenBottom: boolean;
} {
  return {
    spaceRight: marker.right === 'space',
    spaceBottom: marker.bottom === 'space',
    hyphenRight: marker.right === 'hyphen',
    hyphenBottom: marker.bottom === 'hyphen',
  };
}

type CellJson = {
  black: boolean;
  puzzleLetter: string | null;
  marker: CellMarkerType;
};

type ParsedWord = {
  startRow: number;
  startCol: number;
  direction: Direction;
  length: number;
  clue: string;
  nextWord: { startRow: number; startCol: number; direction: Direction } | null;
};

const TOP_LEVEL_KEYS = new Set<string>([
  'version',
  'type',
  'key',
  'gridSize',
  'title',
  'author',
  'grid',
  'words',
]);
// Each accepted version path passes its own allowed-key set: v3 rides the
// incomplete shape with `symmetries`; v5 (2026-12-27) adds a `builder`
// section; every other accepted version (1, 2, and 4 — the v1/v2 schema
// again) rejects both as unknown top-level fields.
const V3_TOP_LEVEL_KEYS = new Set<string>([...TOP_LEVEL_KEYS, 'symmetries']);
const V5_TOP_LEVEL_KEYS = new Set<string>([...TOP_LEVEL_KEYS, 'builder']);
const BUILDER_SECTION_KEYS = new Set<string>(['symmetries']);
const CELL_KEYS = new Set<string>([
  'black',
  'puzzleLetter',
  'spaceRight',
  'spaceBottom',
  'hyphenRight',
  'hyphenBottom',
]);
const WORD_KEYS = new Set<string>([
  'startRow',
  'startCol',
  'direction',
  'length',
  'clue',
  'nextWord',
]);
const NEXT_WORD_KEYS = new Set<string>(['startRow', 'startCol', 'direction']);
const DISPLACED_CLUE_KEYS = new Set<string>(['id', 'clue', 'direction']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isDirection(value: unknown): value is Direction {
  return value === 'across' || value === 'down';
}

function isIntegerInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

type KeyedCoords = { startRow: number; startCol: number; direction: Direction };

function validateKeyedCoordinates(
  obj: Record<string, unknown>,
  baseMessage: string,
  size: number,
  failures: ParseFailure[],
): KeyedCoords | null {
  let hasError = false;

  if (!isIntegerInRange(obj.startRow, 0, size - 1)) {
    failures.push({ message: `${baseMessage} startRow must be an in-bounds integer.` });
    hasError = true;
  }
  if (!isIntegerInRange(obj.startCol, 0, size - 1)) {
    failures.push({ message: `${baseMessage} startCol must be an in-bounds integer.` });
    hasError = true;
  }
  if (!isDirection(obj.direction)) {
    failures.push({ message: `${baseMessage} direction must be 'across' or 'down'.` });
    hasError = true;
  }

  if (hasError) {
    return null;
  }

  return {
    startRow: obj.startRow as number,
    startCol: obj.startCol as number,
    direction: obj.direction as Direction,
  };
}

function unknownKeys(obj: Record<string, unknown>, allowed: Set<string>): string[] {
  return Object.keys(obj).filter((key) => !allowed.has(key));
}

function validateTopLevelExtras(
  parsed: Record<string, unknown>,
  allowedKeys: Set<string>,
  failures: ParseFailure[],
): void {
  const keys = unknownKeys(parsed, allowedKeys).filter((key) => key !== 'displacedClues');
  for (const key of keys) {
    failures.push({ message: `Unknown top-level field "${key}".` });
  }
}

// v3's symmetries field: required on incomplete (the displacedClues precedent —
// the app always writes it, possibly []), forbidden on complete (enforced by
// the caller). Strict duplicates, order preserved, empty selection valid.
function validateSymmetries(
  symmetries: unknown,
  failures: ParseFailure[],
): SymmetryKind[] | null {
  if (!Array.isArray(symmetries)) {
    failures.push({ message: 'symmetries is malformed.' });
    return null;
  }

  const result: SymmetryKind[] = [];
  const seen = new Set<SymmetryKind>();
  let ok = true;

  for (const entry of symmetries) {
    if (!Symmetry.isKind(entry)) {
      failures.push({ message: 'symmetries is malformed.' });
      ok = false;
      continue;
    }
    if (seen.has(entry)) {
      failures.push({ message: `Duplicate symmetry kind: "${entry}".` });
      ok = false;
      continue;
    }
    seen.add(entry);
    result.push(entry);
  }

  return ok ? result : null;
}

// v5's builder section: required on incomplete (the displacedClues precedent —
// the app always writes it, possibly []), forbidden on complete (enforced by
// the caller). A plain object with a strict key set — future session
// configuration lands there consciously — whose inner `symmetries` array
// reuses the shared validator.
function validateBuilderSection(
  builder: unknown,
  failures: ParseFailure[],
): SymmetryKind[] | null {
  if (!isPlainObject(builder)) {
    failures.push({ message: 'builder is malformed.' });
    return null;
  }

  for (const key of unknownKeys(builder, BUILDER_SECTION_KEYS)) {
    failures.push({ message: `builder has unknown field "${key}".` });
  }

  return validateSymmetries(builder.symmetries, failures);
}

function validateGrid(
  grid: unknown,
  size: number,
  fileType: PuzzleFileType,
  failures: ParseFailure[],
): CellJson[][] | null {
  if (!Array.isArray(grid)) {
    failures.push({ message: 'Grid must be a 2D array.' });
    return null;
  }
  if (grid.length !== size) {
    failures.push({ message: `Grid must have ${size} rows.` });
    return null;
  }

  const result: CellJson[][] = [];
  let hasErrors = false;

  for (let r = 0; r < size; r++) {
    const row = grid[r];
    if (!Array.isArray(row) || row.length !== size) {
      failures.push({ message: `Grid row ${r} must have ${size} columns.` });
      hasErrors = true;
      continue;
    }

    const resultRow: CellJson[] = [];
    for (let c = 0; c < size; c++) {
      const validated = validateCell(row[c], r, c, fileType, failures);
      if (validated === null) {
        hasErrors = true;
      } else {
        resultRow.push(validated);
      }
    }
    result.push(resultRow);
  }

  return hasErrors ? null : result;
}

function validateCell(
  cell: unknown,
  r: number,
  c: number,
  fileType: PuzzleFileType,
  failures: ParseFailure[],
): CellJson | null {
  if (!isPlainObject(cell)) {
    failures.push({ message: `Cell at row ${r}, col ${c} is malformed.` });
    return null;
  }

  const unknownCellKeys = unknownKeys(cell, CELL_KEYS);
  if (unknownCellKeys.length > 0) {
    failures.push({
      message: `Cell at row ${r}, col ${c} has unknown field "${unknownCellKeys[0]}".`,
    });
    return null;
  }

  if (typeof cell.black !== 'boolean') {
    failures.push({ message: `Cell at row ${r}, col ${c} is malformed.` });
    return null;
  }

  if (!('puzzleLetter' in cell)) {
    failures.push({ message: `Cell at row ${r}, col ${c} is malformed.` });
    return null;
  }

  const letter = cell.puzzleLetter;
  if (letter !== null && (typeof letter !== 'string' || Letter.try(letter) === null)) {
    failures.push({ message: `Cell at row ${r}, col ${c} is malformed.` });
    return null;
  }

  const markerKeys = ['spaceRight', 'spaceBottom', 'hyphenRight', 'hyphenBottom'] as const;
  for (const key of markerKeys) {
    if (key in cell && typeof cell[key] !== 'boolean') {
      failures.push({ message: `Cell at row ${r}, col ${c} is malformed.` });
      return null;
    }
  }

  const marker = markerFromJson(
    !!cell.spaceRight,
    !!cell.spaceBottom,
    !!cell.hyphenRight,
    !!cell.hyphenBottom,
    r,
    c,
    failures,
  );
  if (marker === null) {
    return null;
  }

  if (fileType === 'complete' && cell.black === false && letter === null) {
    failures.push({
      message: `White cell at row ${r}, col ${c} is missing puzzleLetter (complete files require it).`,
    });
    return null;
  }

  return {
    black: cell.black,
    puzzleLetter: letter as string | null,
    marker,
  };
}

function validateWords(
  words: unknown,
  size: number,
  failures: ParseFailure[],
): ParsedWord[] | null {
  if (!Array.isArray(words)) {
    failures.push({ message: 'Words must be an array.' });
    return null;
  }

  const result: ParsedWord[] = [];
  let hasErrors = false;

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    let wordError = false;

    if (!isPlainObject(word)) {
      failures.push({ message: `Word ${i}: word is not an object.` });
      hasErrors = true;
      continue;
    }

    for (const key of unknownKeys(word, WORD_KEYS)) {
      failures.push({ message: `Word ${i} has unknown field "${key}".` });
      wordError = true;
    }

    const length = word.length;
    const clue = word.clue;
    const nextWord = word.nextWord;

    const keyedCoords = validateKeyedCoordinates(
      word,
      `Word ${i}:`,
      size,
      failures,
    );
    if (keyedCoords === null) {
      wordError = true;
    }

    if (typeof length !== 'number' || !Number.isInteger(length) || length < 2) {
      failures.push({ message: `Word ${i}: length must be an integer >= 2.` });
      wordError = true;
    }
    if (typeof clue !== 'string') {
      failures.push({ message: `Word ${i}: clue must be a string.` });
      wordError = true;
    }

    let parsedNextWord: ParsedWord['nextWord'] = null;
    if (nextWord !== null) {
      if (!isPlainObject(nextWord)) {
        failures.push({ message: `Word ${i}: nextWord must be an object or null.` });
        wordError = true;
      } else {
        for (const key of unknownKeys(nextWord, NEXT_WORD_KEYS)) {
          failures.push({ message: `Word ${i}: nextWord has unknown field "${key}".` });
          wordError = true;
        }

        parsedNextWord = validateKeyedCoordinates(
          nextWord,
          `Word ${i}: nextWord`,
          size,
          failures,
        );
        if (parsedNextWord === null) {
          wordError = true;
        }
      }
    }

    if (!wordError && keyedCoords !== null) {
      result.push({
        startRow: keyedCoords.startRow,
        startCol: keyedCoords.startCol,
        direction: keyedCoords.direction,
        length: length as number,
        clue: clue as string,
        nextWord: parsedNextWord,
      });
    }

    hasErrors = hasErrors || wordError;
  }

  return hasErrors ? null : result;
}

function buildDomainGrid(cells: CellJson[][]): Grid {
  return cells.map((row) =>
    row.map((cd) => {
      if (cd.black) return Cell.black();
      const cell = Cell.white();
      const withLetter =
        cd.puzzleLetter === null ? cell : Cell.setAnswerLetter(cell, Letter.try(cd.puzzleLetter));
      return Cell.setMarker(withLetter, cd.marker);
    }),
  );
}

function buildDomainWords(parsedWords: ParsedWord[]): DerivedWord[] {
  return parsedWords.map((pw) => ({
    key: {
      startRow: Row.of(pw.startRow),
      startCol: Col.of(pw.startCol),
      direction: pw.direction,
    },
    length: WordLength.of(pw.length),
    clue: pw.clue,
    nextWord:
      pw.nextWord === null
        ? null
        : {
            startRow: Row.of(pw.nextWord.startRow),
            startCol: Col.of(pw.nextWord.startCol),
            direction: pw.nextWord.direction,
          },
  }));
}

function crossCheckWords(
  parsedWords: ParsedWord[],
  derivedWords: DerivedWord[],
  failures: ParseFailure[],
): boolean {
  const derivedMap = new Map<string, DerivedWord>();
  for (const w of derivedWords) {
    derivedMap.set(WordKey.toCanonical(w.key), w);
  }

  const listedKeys = new Set<string>();
  let ok = true;

  for (const [i, pw] of parsedWords.entries()) {
    const key = WordKey.toCanonical({
      startRow: Row.of(pw.startRow),
      startCol: Col.of(pw.startCol),
      direction: pw.direction,
    });
    listedKeys.add(key);

    const derived = derivedMap.get(key);
    if (derived === undefined) {
      failures.push({ message: `Word ${i} does not correspond to a maximal white run in the grid.` });
      ok = false;
    } else if (derived.length !== pw.length) {
      failures.push({ message: `Word ${i}: length does not match grid-derived length.` });
      ok = false;
    }
  }

  for (const w of derivedWords) {
    const key = WordKey.toCanonical(w.key);
    if (!listedKeys.has(key)) {
      failures.push({
        message: `Grid-derived word at ${w.key.startRow},${w.key.startCol},${w.key.direction} is not listed in words.`,
      });
      ok = false;
    }
  }

  return ok;
}

function validateNextWordReferences(words: Word[], failures: ParseFailure[]): boolean {
  const map = WordMap.fromWords(words);
  let ok = true;

  for (const [i, w] of words.entries()) {
    if (w.nextWord !== null && !WordMap.has(map, w.nextWord)) {
      failures.push({ message: `Word ${i} has a dangling nextWord reference.` });
      ok = false;
    }
  }

  return ok;
}

function validateChains(words: Word[], failures: ParseFailure[]): boolean {
  const violations = ChainValidation.validate(words);
  for (const v of violations) {
    switch (v.kind) {
      case 'cycle':
        failures.push({ message: 'Chain validation failed: cycle detected.' });
        break;
      case 'branch':
        failures.push({ message: 'Chain validation failed: branch detected.' });
        break;
      case 'dangling':
        failures.push({ message: 'Chain validation failed: dangling nextWord.' });
        break;
      case 'self-reference':
        failures.push({ message: 'Chain validation failed: self-reference.' });
        break;
    }
  }
  return violations.length === 0;
}

function validateClues(words: Word[], fileType: PuzzleFileType, failures: ParseFailure[]): boolean {
  if (fileType === 'incomplete') {
    return true;
  }

  const violations = CompletenessCheck.clueViolations(words);
  for (const v of violations) {
    switch (v.kind) {
      case 'missing-clue':
        failures.push({
          message: `Word ${Number(v.wordNumber)} ${v.direction} (chain head) is missing a clue.`,
        });
        break;
      case 'non-head-clue':
        failures.push({
          message: `Word ${Number(v.wordNumber)} ${v.direction} is a non-head chain word with a non-empty clue (not allowed in complete files).`,
        });
        break;
      case 'no-words':
        failures.push({
          message: 'A complete puzzle must contain at least one word.',
        });
        break;
    }
  }

  return violations.length === 0;
}

function validateDisplacedClues(
  displacedClues: unknown,
  failures: ParseFailure[],
): { id: DisplacedClueId; clue: string; direction: Direction }[] | null {
  if (!Array.isArray(displacedClues)) {
    failures.push({ message: 'displacedClues is malformed.' });
    return null;
  }

  const result: { id: DisplacedClueId; clue: string; direction: Direction }[] = [];
  const seenIds = new Set<string>();
  let ok = true;

  for (const entry of displacedClues) {
    if (!isPlainObject(entry)) {
      failures.push({ message: 'displacedClues is malformed.' });
      ok = false;
      continue;
    }

    unknownKeys(entry, DISPLACED_CLUE_KEYS).forEach(() => {
      failures.push({ message: 'displacedClues is malformed.' });
      ok = false;
    });

    const id = entry.id;
    const clue = entry.clue;
    const direction = entry.direction;

    if (typeof id !== 'string' || typeof clue !== 'string' || !isDirection(direction)) {
      failures.push({ message: 'displacedClues is malformed.' });
      ok = false;
      continue;
    }

    const validatedId = DisplacedClueId.try(id);
    if (validatedId === null) {
      failures.push({ message: `displacedClue id is not a valid UUID v4: ${id}.` });
      ok = false;
      continue;
    }

    if (seenIds.has(id)) {
      failures.push({ message: `Duplicate displacedClue id: ${id}.` });
      ok = false;
      continue;
    }
    seenIds.add(id);

    result.push({ id: validatedId, clue, direction });
  }

  return ok ? result : null;
}

function normalizeV1ChainBoundaries(grid: Grid, words: Word[]): Grid {
  let g = grid;

  for (const w of words) {
    if (w.nextWord === null) continue;
    g = ChainMarker.materializeDefaultBoundary(g, w);
  }

  return g;
}

type ShapeResult =
  | { ok: true; puzzle: Puzzle; fileType: PuzzleFileType; displacedClues: DisplacedClue[]; symmetries: SymmetryKind[] }
  | { ok: false; failures: ParseFailure[] };

type PuzzleHeader = {
  fileType: PuzzleFileType;
  puzzleKey: PuzzleKey;
  gridSize: GridSize;
  title: string;
  author: string;
};

// Header scalars shared by every accepted version: type, key, gridSize,
// title/author, and the complete-file displacedClues exclusion.
function validateHeader(
  parsed: Record<string, unknown>,
  failures: ParseFailure[],
): PuzzleHeader | null {
  const fileType = parsed.type;
  if (fileType !== 'incomplete' && fileType !== 'complete') {
    failures.push({ message: 'Unknown or missing file type.' });
  }

  const keyRaw = parsed.key;
  const puzzleKey = typeof keyRaw === 'string' ? PuzzleKey.try(keyRaw) : null;
  if (puzzleKey === null) {
    failures.push({ message: 'Invalid puzzle key (must be a UUID v4).' });
  }

  const gridSizeRaw = parsed.gridSize;
  const gridSize = typeof gridSizeRaw === 'number' ? GridSize.try(gridSizeRaw) : null;
  if (gridSize === null) {
    failures.push({ message: 'Grid size must be an integer between 2 and 25.' });
  }

  const titleRaw = parsed.title;
  const authorRaw = parsed.author;
  if (typeof titleRaw !== 'string' || typeof authorRaw !== 'string') {
    failures.push({ message: 'Title and author must be strings.' });
  }

  if (fileType === 'complete' && 'displacedClues' in parsed) {
    failures.push({ message: 'Complete puzzles must not include displacedClues.' });
  }

  if (
    failures.length > 0 ||
    (fileType !== 'incomplete' && fileType !== 'complete') ||
    gridSize === null ||
    puzzleKey === null ||
    typeof titleRaw !== 'string' ||
    typeof authorRaw !== 'string'
  ) {
    return null;
  }

  return {
    fileType,
    puzzleKey,
    gridSize,
    title: titleRaw,
    author: authorRaw,
  };
}

// The shared orchestration below the header: grid/word validation, derivation,
// cross-checks, numbering, chain/clue validation, displacedClues (incomplete
// only), and puzzle construction. The v1 boundary normalization conditional
// predates the v3 split and stays untouched.
function parseCore(
  parsed: Record<string, unknown>,
  header: PuzzleHeader,
  failures: ParseFailure[],
): { puzzle: Puzzle; displacedClues: DisplacedClue[] } | null {
  const { fileType, puzzleKey, gridSize, title, author } = header;

  const cells = validateGrid(parsed.grid, Number(gridSize), fileType, failures);
  const parsedWords = validateWords(parsed.words, Number(gridSize), failures);

  if (cells === null || parsedWords === null) {
    return null;
  }

  let grid = buildDomainGrid(cells);
  const derivedWords = WordDerivation.derive(grid);

  if (!crossCheckWords(parsedWords, derivedWords, failures)) {
    return null;
  }

  const domainWordsRaw: DerivedWord[] = buildDomainWords(parsedWords);
  const numberedWords = Numbering.assign(grid, domainWordsRaw);

  validateNextWordReferences(numberedWords, failures);
  validateChains(numberedWords, failures);
  validateClues(numberedWords, fileType, failures);

  const displacedCluesResult =
    fileType === 'incomplete' ? validateDisplacedClues(parsed.displacedClues, failures) : [];

  if (failures.length > 0) {
    return null;
  }

  if (parsed.version === 1) {
    grid = normalizeV1ChainBoundaries(grid, numberedWords);
  }

  const puzzle: Puzzle = {
    key: puzzleKey,
    gridSize,
    grid,
    words: numberedWords,
    title: Title.of(title),
    author: Author.of(author),
  };

  const displacedClues: DisplacedClue[] =
    displacedCluesResult?.map((d) => ({
      id: d.id,
      clue: d.clue,
      direction: d.direction,
    })) ?? [];

  return { puzzle, displacedClues };
}

// The v1/v2/v4 path: v4 (2026-12-27) is the v1/v2 schema again — the v3-only
// `symmetries` field is editor configuration that never belonged in the wire
// format, so it stays an unknown top-level field here, and the ok branch
// reports the v1/v2 compatibility convention `symmetries: []`.
function parseLegacyShape(parsed: Record<string, unknown>): ShapeResult {
  const failures: ParseFailure[] = [];

  validateTopLevelExtras(parsed, TOP_LEVEL_KEYS, failures);

  if (parsed.version !== 1 && parsed.version !== 2 && parsed.version !== 4) {
    failures.push({ message: 'Unknown or missing version.' });
  }

  const header = validateHeader(parsed, failures);
  if (header === null) {
    return { ok: false, failures };
  }

  const core = parseCore(parsed, header, failures);
  if (core === null) {
    return { ok: false, failures };
  }

  return {
    ok: true,
    puzzle: core.puzzle,
    fileType: header.fileType,
    displacedClues: core.displacedClues,
    symmetries: [],
  };
}

// The v3 path: its own parse run over the same sub-validators and shared
// header/core orchestration, differing only in the top-level key set (gains
// `symmetries`) and the symmetries rules — required on incomplete, forbidden
// on complete.
function parseV3Shape(parsed: Record<string, unknown>): ShapeResult {
  const failures: ParseFailure[] = [];

  validateTopLevelExtras(parsed, V3_TOP_LEVEL_KEYS, failures);

  const header = validateHeader(parsed, failures);

  if (header?.fileType === 'complete' && 'symmetries' in parsed) {
    failures.push({ message: 'Complete puzzles must not include symmetries.' });
  }

  if (header === null) {
    return { ok: false, failures };
  }

  const symmetries =
    header.fileType === 'incomplete' ? validateSymmetries(parsed.symmetries, failures) : [];
  if (symmetries === null) {
    return { ok: false, failures };
  }

  const core = parseCore(parsed, header, failures);
  if (core === null) {
    return { ok: false, failures };
  }

  return {
    ok: true,
    puzzle: core.puzzle,
    fileType: header.fileType,
    displacedClues: core.displacedClues,
    symmetries,
  };
}

// The v5 path: the v1/v2/v4 flat shape plus a `builder` section carrying the
// Builder's session configuration, so it never appears as loose puzzle
// fields. The section is required on incomplete (the displacedClues
// precedent) and forbidden on complete; its `symmetries` array is the parse
// result's selection. Shares the sub-validators and header/core orchestration
// exactly as the v3 path does.
function parseV5Shape(parsed: Record<string, unknown>): ShapeResult {
  const failures: ParseFailure[] = [];

  validateTopLevelExtras(parsed, V5_TOP_LEVEL_KEYS, failures);

  const header = validateHeader(parsed, failures);

  if (header?.fileType === 'complete' && 'builder' in parsed) {
    failures.push({ message: 'Complete puzzles must not include a builder section.' });
  }

  if (header === null) {
    return { ok: false, failures };
  }

  const symmetries =
    header.fileType === 'incomplete' ? validateBuilderSection(parsed.builder, failures) : [];
  if (symmetries === null) {
    return { ok: false, failures };
  }

  const core = parseCore(parsed, header, failures);
  if (core === null) {
    return { ok: false, failures };
  }

  return {
    ok: true,
    puzzle: core.puzzle,
    fileType: header.fileType,
    displacedClues: core.displacedClues,
    symmetries,
  };
}

export const parsePuzzleShape = (
  parsed: unknown,
):
  | { ok: true; puzzle: Puzzle; fileType: PuzzleFileType; displacedClues: DisplacedClue[]; symmetries: SymmetryKind[] }
  | { ok: false; failures: ParseFailure[] } => {
  const failures: ParseFailure[] = [];

  if (!isPlainObject(parsed)) {
    failures.push({ message: 'File is not a valid JSON object.' });
    return { ok: false, failures };
  }

  if (parsed.version === 3) {
    return parseV3Shape(parsed);
  }

  if (parsed.version === 5) {
    return parseV5Shape(parsed);
  }

  return parseLegacyShape(parsed);
};

function buildSerializedOutput(
  p: Puzzle,
  type: PuzzleFileType,
  displacedClues: DisplacedClue[],
  symmetries: readonly SymmetryKind[],
) {
  const size = Number(p.gridSize);
  const grid: unknown[][] = p.grid.map((row) =>
    row.map((cell) => ({
      black: cell.black,
      puzzleLetter: cell.black ? null : cell.answerLetter ? String(cell.answerLetter) : null,
      ...markerToJson(cell.marker),
    })),
  );

  const words = p.words.map((w) => ({
    startRow: Number(w.key.startRow),
    startCol: Number(w.key.startCol),
    direction: w.key.direction,
    length: w.length,
    clue: w.clue,
    nextWord:
      w.nextWord === null
        ? null
        : {
            startRow: Number(w.nextWord.startRow),
            startCol: Number(w.nextWord.startCol),
            direction: w.nextWord.direction,
          },
  }));

  const base = {
    version: 5,
    type,
    key: p.key,
    gridSize: size,
    title: p.title,
    author: p.author,
    grid,
    words,
  };

  // v5 output: the Builder's session configuration rides a dedicated
  // `builder` section on incomplete files (never as loose puzzle fields);
  // complete files carry neither the section nor displacedClues.
  if (type === 'incomplete') {
    return {
      ...base,
      displacedClues: displacedClues.map((d) => ({
        id: d.id,
        clue: d.clue,
        direction: d.direction,
      })),
      builder: { symmetries: [...symmetries] },
    };
  }

  return base;
}

export const serializeIncompleteShape = (
  p: Puzzle,
  displacedClues: DisplacedClue[],
  symmetries: readonly SymmetryKind[],
): object => {
  return buildSerializedOutput(p, 'incomplete', displacedClues, symmetries);
};

export const serializeCompleteShape = (p: Puzzle): object => {
  return buildSerializedOutput(p, 'complete', [], []);
};
