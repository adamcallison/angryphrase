import { describe, it, expect, vi } from 'vitest';
import { collectBundledPuzzleFiles, parseBundledPuzzles } from '../../../src/ui/bindings/bundledPuzzles';
import { GridSize } from '../../../src/domain/grid/GridSize';
import { PuzzleKey } from '../../../src/domain/puzzle/PuzzleKey';
import { Puzzle } from '../../../src/domain/puzzle/Puzzle';
import { Cell } from '../../../src/domain/grid/Cell';
import { Grid } from '../../../src/domain/grid/Grid';
import { Row } from '../../../src/domain/grid/Row';
import { Col } from '../../../src/domain/grid/Col';
import { Letter } from '../../../src/domain/letter/Letter';
import { Title } from '../../../src/domain/puzzle/Title';
import { Author } from '../../../src/domain/puzzle/Author';
import { WordDerivation } from '../../../src/domain/word/WordDerivation';
import { Numbering } from '../../../src/domain/word/Numbering';
import { serializeComplete, serializeIncomplete } from '../../../src/domain/format/v1Json';
import { SeededRng } from '../../fakes/SeededRng';

function makeCompletePuzzle(seed: number, size: number): Puzzle {
  const rng = new SeededRng(seed);
  const key = PuzzleKey.generate(rng);
  let puzzle = Puzzle.blank(GridSize.of(size), key);
  let grid = puzzle.grid;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const letter = Letter.try(String.fromCharCode(65 + ((r * size + c) % 26)));
      if (letter === null) throw new Error('makeCompletePuzzle: invalid letter');
      grid = Grid.setCell(grid, Row.of(r), Col.of(c), Cell.setAnswerLetter(Cell.white(), letter));
    }
  }

  puzzle = Puzzle.withGrid(puzzle, grid);
  const derived = WordDerivation.derive(grid);
  const numbered = Numbering.assign(grid, derived);
  const wordsWithClues = numbered.map((w) => ({ ...w, clue: 'Clue' }));
  puzzle = Puzzle.withWords(puzzle, wordsWithClues);
  puzzle = Puzzle.withMetadata(puzzle, Title.of('Bundled Title'), Author.of('Bundled Author'));
  return puzzle;
}

describe('bundledPuzzles.ts', () => {
  describe('parseBundledPuzzles', () => {
    it('parseBundledPuzzles: one valid complete file yields one entry with the right id, title, author, and byte-identical fileContent', () => {
      const puzzle = makeCompletePuzzle(1, 3);
      const fileContent = serializeComplete(puzzle);
      const files: Record<string, string> = {
        '../../assets/included_puzzles/puzzle-a.json': fileContent,
      };

      const bundled = parseBundledPuzzles(files);

      expect(bundled).toHaveLength(1);
      const entry = bundled[0];
      if (entry === undefined) throw new Error('expected one bundled entry');
      expect(entry.id).toBe('puzzle-a.json');
      expect(entry.title).toBe(puzzle.title);
      expect(entry.author).toBe(puzzle.author);
      expect(entry.fileContent).toBe(fileContent);
    });

    it('parseBundledPuzzles: garbage text is dropped with one warning naming the file', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const files: Record<string, string> = {
        '../../assets/included_puzzles/garbage.json': 'this is not json',
      };

      const bundled = parseBundledPuzzles(files);

      expect(bundled).toEqual([]);
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(String(warnSpy.mock.calls[0]?.[0])).toContain('garbage.json');
      warnSpy.mockRestore();
    });

    it('parseBundledPuzzles: a serialized incomplete puzzle is dropped', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const puzzle = makeCompletePuzzle(2, 3);
      const files: Record<string, string> = {
        '../../assets/included_puzzles/work-in-progress.json': serializeIncomplete(puzzle, [], []),
      };

      const bundled = parseBundledPuzzles(files);

      expect(bundled).toEqual([]);
      warnSpy.mockRestore();
    });

    it('parseBundledPuzzles: multiple entries come back sorted by id', () => {
      const files: Record<string, string> = {
        '../../assets/included_puzzles/puzzle-b.json': serializeComplete(makeCompletePuzzle(3, 3)),
        '../../assets/included_puzzles/puzzle-a.json': serializeComplete(makeCompletePuzzle(4, 3)),
      };

      const bundled = parseBundledPuzzles(files);

      expect(bundled.map((b) => b.id)).toEqual(['puzzle-a.json', 'puzzle-b.json']);
    });

    it('parseBundledPuzzles: an empty record yields an empty list', () => {
      expect(parseBundledPuzzles({})).toEqual([]);
    });
  });

  it('collectBundledPuzzleFiles: returns a non-empty record whose keys all end in .json', () => {
    const files = collectBundledPuzzleFiles();

    const keys = Object.keys(files);
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {
      expect(key.endsWith('.json')).toBe(true);
    }
  });
});
