import { describe, it, expect, vi } from 'vitest';
import * as v1 from '../../../src/domain/format/v1';
import { serializeIncompleteShape } from '../../../src/domain/format/v1';
import { serializeIncomplete } from '../../../src/domain/format/v1Json';
import {
  serializeBuilderSnapshot,
  parseBuilderSnapshot,
  serializePlayerProgress,
  parsePlayerProgress,
  serializePlayerSession,
  parsePlayerSession,
  serializeAppSettings,
  parseAppSettings,
  type BuilderSnapshot,
  type PlayerProgressBlob,
} from '../../../src/ui/bindings/persistenceCodec';
import type { SettingsState } from '../../../src/app/state/settings';
import { BuilderState } from '../../../src/builder/state/state';
import { PlayerState } from '../../../src/player/state/state';
import { Puzzle } from '../../../src/domain/puzzle/Puzzle';
import { PuzzleKey } from '../../../src/domain/puzzle/PuzzleKey';
import { Title } from '../../../src/domain/puzzle/Title';
import { Author } from '../../../src/domain/puzzle/Author';
import { GridSize } from '../../../src/domain/grid/GridSize';
import { Grid } from '../../../src/domain/grid/Grid';
import { Cell } from '../../../src/domain/grid/Cell';
import { Letter } from '../../../src/domain/letter/Letter';
import { Row } from '../../../src/domain/grid/Row';
import { Col } from '../../../src/domain/grid/Col';
import { DisplacedClue } from '../../../src/domain/builder/DisplacedClue';
import { Numbering } from '../../../src/domain/word/Numbering';
import { WordDerivation } from '../../../src/domain/word/WordDerivation';
import { WordNumber } from '../../../src/domain/word/WordNumber';
import { WordLength } from '../../../src/domain/word/WordLength';
import type { Word } from '../../../src/domain/word/Word';
import { SeededRng } from '../../fakes/SeededRng';
import type { SymmetryKind } from '../../../src/domain/grid/Symmetry';
import type { BuilderState as BuilderStateType } from '../../../src/builder/state/state';
import type { PlayerState as PlayerStateType } from '../../../src/player/state/state';
import type { Puzzle as PuzzleType } from '../../../src/domain/puzzle/Puzzle';

function makeRng(seed: number): SeededRng {
  return new SeededRng(seed);
}

function makeBuilderState(seed: number, overrides?: Partial<BuilderStateType>): BuilderStateType {
  const rng = makeRng(seed);
  const key = PuzzleKey.generate(rng);
  const state = BuilderState.blank(GridSize.of(5), key);
  return {
    ...state,
    puzzle: overrides?.puzzle ?? state.puzzle,
    displacedClues: overrides?.displacedClues ?? state.displacedClues,
    mode: overrides?.mode ?? state.mode,
    subMode: overrides?.subMode ?? state.subMode,
    cursor: overrides?.cursor ?? state.cursor,
  };
}

type SolvingPlayerState = Extract<PlayerStateType, { phase: 'solving' }>;

function makePlayerSolvingState(seed: number, overrides?: { puzzle?: PuzzleType }): SolvingPlayerState {
  const rng = makeRng(seed);
  const puzzle = overrides?.puzzle ?? Puzzle.blank(GridSize.of(5), PuzzleKey.generate(rng));
  return PlayerState.loaded(puzzle) as SolvingPlayerState;
}

function makeAllBlackPuzzle(seed: number, size: number): PuzzleType {
  const rng = makeRng(seed);
  const key = PuzzleKey.generate(rng);
  const puzzle = Puzzle.blank(GridSize.of(size), key);
  let grid = puzzle.grid;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      grid = Grid.setCell(grid, Row.of(r), Col.of(c), Cell.black());
    }
  }
  const words = Numbering.assign(grid, WordDerivation.derive(grid));
  return Puzzle.withWords(Puzzle.withGrid(puzzle, grid), words);
}

function makeCompletePuzzle(seed: number): PuzzleType {
  const rng = makeRng(seed);
  const key = PuzzleKey.generate(rng);
  let p = Puzzle.blank(GridSize.of(2), key);
  let grid = p.grid;
  grid = Grid.setCell(grid, Row.of(0), Col.of(0), Cell.setAnswerLetter(Cell.white(), Letter.try('A')));
  grid = Grid.setCell(grid, Row.of(0), Col.of(1), Cell.setAnswerLetter(Cell.white(), Letter.try('B')));
  grid = Grid.setCell(grid, Row.of(1), Col.of(0), Cell.black());
  grid = Grid.setCell(grid, Row.of(1), Col.of(1), Cell.black());
  p = Puzzle.withGrid(p, grid);
  const word: Word = {
    key: { startRow: Row.of(0), startCol: Col.of(0), direction: 'across' },
    number: WordNumber.of(1),
    length: WordLength.of(2),
    clue: 'Head clue',
    nextWord: null,
  };
  p = Puzzle.withWords(p, [word]);
  p = Puzzle.withMetadata(p, Title.of('Title'), Author.of('Author'));
  return p;
}

describe('persistenceCodec.ts', () => {
  describe('serializeBuilderSnapshot + parseBuilderSnapshot', () => {
    it('serializeBuilderSnapshot: output JSON has version=1, kind="builder-snapshot", mode from state.mode, no wrapper symmetries field, and no subMode field', () => {
      const state = {
        ...makeBuilderState(1, {
          mode: 'fill',
          subMode: { kind: 'join', source: { startRow: Row.of(0), startCol: Col.of(0), direction: 'across' } },
        }),
        symmetries: ['rot-180'] as SymmetryKind[],
      };
      const json = serializeBuilderSnapshot(state);
      const parsed = JSON.parse(json);
      expect(parsed.version).toBe(1);
      expect(parsed.kind).toBe('builder-snapshot');
      expect(parsed.mode).toBe('fill');
      // Since format v5 the wrapper no longer carries the selection — the
      // embedded v5 puzzle's builder section owns the fact.
      expect(parsed.symmetries).toBeUndefined();
      expect(parsed.puzzle.builder).toEqual({ symmetries: ['rot-180'] });
      expect(parsed.subMode).toBeUndefined();
    });

    it('serializeBuilderSnapshot: cursor field is omitted (not persisted)', () => {
      const state = makeBuilderState(2, {
        cursor: { row: Row.of(0), col: Col.of(0), direction: 'across' },
      });
      const json = serializeBuilderSnapshot(state);
      const parsed = JSON.parse(json);
      expect(parsed.cursor).toBeUndefined();
    });

    it('parseBuilderSnapshot: round-trips a snapshot built via serializeBuilderSnapshot', () => {
      const rng = makeRng(4);
      const clue = DisplacedClue.create(rng, 'round-trip clue', 'down');
      const puzzle = makeAllBlackPuzzle(5, 3);
      const state = makeBuilderState(6, { mode: 'fill', puzzle, displacedClues: [clue] });
      const json = serializeBuilderSnapshot(state);
      const result = parseBuilderSnapshot(json);
      expect(result).not.toBeNull();
      const snap = result as BuilderSnapshot;
      expect(snap.mode).toBe('fill');
      expect(snap.displacedClues).toHaveLength(1);
      expect(snap.displacedClues[0]?.clue).toBe('round-trip clue');
      expect(snap.puzzle.key).toBe(state.puzzle.key);
      expect(snap.puzzle.gridSize).toBe(state.puzzle.gridSize);
      expect(snap.puzzle.grid).toEqual(state.puzzle.grid);
    });

    it('serializeBuilderSnapshot: wrapper embeds the structural shape directly (no JSON round-trip)', () => {
      const state = makeBuilderState(100, { mode: 'fill' });
      const originalStringify = JSON.stringify;
      const stringifySpy = vi.spyOn(JSON, 'stringify').mockImplementation((...args) => originalStringify(...args));
      let shapeRef: unknown;
      const originalSerialize = serializeIncompleteShape;
      const shapeSpy = vi.spyOn(v1, 'serializeIncompleteShape').mockImplementation((p, clues, syms) => {
        shapeRef = originalSerialize(p, clues, syms);
        return shapeRef as object;
      });
      serializeBuilderSnapshot(state);
      const lastCall = stringifySpy.mock.calls.at(-1)!;
      const wrapper = lastCall[0] as { puzzle: unknown };
      expect(wrapper.puzzle).toBe(shapeRef);
      shapeSpy.mockRestore();
      stringifySpy.mockRestore();
    });

    it('parseBuilderSnapshot: embedded puzzle is parsed as the structural shape, not via JSON.stringify', () => {
      const puzzle = makeAllBlackPuzzle(11, 3);
      const wrapperObj = {
        version: 1,
        kind: 'builder-snapshot',
        puzzle: serializeIncompleteShape(puzzle, [], []),
        mode: 'design' as const,
      };
      const blob = JSON.stringify(wrapperObj);
      const parseShapeSpy = vi.spyOn(v1, 'parsePuzzleShape');
      const stringifySpy = vi.spyOn(JSON, 'stringify');
      const result = parseBuilderSnapshot(blob);
      expect(result).not.toBeNull();
      expect(parseShapeSpy).toHaveBeenCalledWith(wrapperObj.puzzle);
      expect(stringifySpy).not.toHaveBeenCalled();
      parseShapeSpy.mockRestore();
      stringifySpy.mockRestore();
    });

    it('serializeBuilderSnapshot / parseBuilderSnapshot byte-identical wire JSON before and after structural refactor', () => {
      const puzzle = makeAllBlackPuzzle(13, 4);
      const state = makeBuilderState(12, { mode: 'fill', puzzle });
      const json = serializeBuilderSnapshot(state);
      const wrapper = JSON.parse(json) as { puzzle: unknown };
      expect(JSON.stringify(wrapper.puzzle)).toBe(serializeIncomplete(puzzle, [], []));
    });

    it('parseBuilderSnapshot: invalid embedded puzzle (rejected by parsePuzzleShape) returns null', () => {
      const blob = JSON.stringify({
        version: 1,
        kind: 'builder-snapshot',
        puzzle: {
          version: 1,
          type: 'complete',
          key: '00000000-0000-4000-8000-000000000000',
          gridSize: 3,
          title: '',
          author: '',
          grid: [],
          words: [],
        },
        mode: 'design',
      });
      expect(parseBuilderSnapshot(blob)).toBeNull();
    });

    it('parseBuilderSnapshot: a snapshot round-trip carries the selection in the embedded puzzle\'s builder section, with no wrapper field', () => {
      const selection: SymmetryKind[] = ['rot-180', 'mirror-vertical'];
      const state = { ...makeBuilderState(16), symmetries: selection };
      const json = serializeBuilderSnapshot(state);
      const parsed = JSON.parse(json);
      // The embedded v5 puzzle owns the selection; the wrapper never carries it.
      expect(parsed.symmetries).toBeUndefined();
      expect('symmetries' in parsed.puzzle).toBe(false);
      expect(parsed.puzzle.builder).toEqual({ symmetries: ['rot-180', 'mirror-vertical'] });
      const result = parseBuilderSnapshot(json);
      expect(result).not.toBeNull();
      expect(result?.symmetries).toEqual(['rot-180', 'mirror-vertical']);
    });

    it('parseBuilderSnapshot: an interim v4-era snapshot (wrapper field present, embedded v4 puzzle) still restores the wrapper selection', () => {
      const selection: SymmetryKind[] = ['rot-180', 'mirror-vertical'];
      const state = makeBuilderState(16, { mode: 'fill' });
      const wrapper = JSON.parse(serializeBuilderSnapshot(state)) as {
        puzzle: Record<string, unknown>;
        symmetries?: unknown;
      };
      // Interim (v4-era) blob shape: the selection rides the wrapper field
      // beside mode; the embedded puzzle is a v4 shape with no builder section.
      wrapper.symmetries = selection;
      wrapper.puzzle.version = 4;
      delete wrapper.puzzle.builder;
      const result = parseBuilderSnapshot(JSON.stringify(wrapper));
      expect(result).not.toBeNull();
      expect(result?.symmetries).toEqual(['rot-180', 'mirror-vertical']);
    });

    it('parseBuilderSnapshot: a v3-era snapshot (selection only inside the embedded v3 puzzle) still restores it', () => {
      const selection: SymmetryKind[] = ['rot-90', 'mirror-diagonal'];
      const state = makeBuilderState(18, { mode: 'fill' });
      const wrapper = JSON.parse(serializeBuilderSnapshot(state)) as {
        puzzle: Record<string, unknown>;
        symmetries?: unknown;
      };
      // v3-era blob shape: no wrapper symmetries field, no builder section —
      // the selection rides the embedded v3 puzzle's own symmetries field.
      delete wrapper.symmetries;
      delete wrapper.puzzle.builder;
      wrapper.puzzle.version = 3;
      wrapper.puzzle.symmetries = selection;
      const result = parseBuilderSnapshot(JSON.stringify(wrapper));
      expect(result).not.toBeNull();
      expect(result?.symmetries).toEqual(['rot-90', 'mirror-diagonal']);
    });

    it('parseBuilderSnapshot: absent wrapper symmetries with a section-free embedded puzzle (neither source present) restores []', () => {
      const state = makeBuilderState(17, { mode: 'fill' });
      const wrapper = JSON.parse(serializeBuilderSnapshot(state)) as {
        puzzle: Record<string, unknown>;
        symmetries?: unknown;
      };
      delete wrapper.symmetries;
      // Downgrade the embedded puzzle to v4: no wrapper field, no builder
      // section — no selection source at all.
      wrapper.puzzle.version = 4;
      delete wrapper.puzzle.builder;
      const result = parseBuilderSnapshot(JSON.stringify(wrapper));
      expect(result).not.toBeNull();
      expect(result?.symmetries).toEqual([]);
    });

    it('parseBuilderSnapshot: an old-shape blob (v2 embedded puzzle, no wrapper symmetries field) restores an empty selection', () => {
      const state = makeBuilderState(17, { mode: 'fill' });
      const wrapper = JSON.parse(serializeBuilderSnapshot(state)) as {
        puzzle: { version?: unknown; symmetries?: unknown; builder?: unknown };
        symmetries?: unknown;
      };
      delete wrapper.symmetries;
      delete wrapper.puzzle.symmetries;
      delete wrapper.puzzle.builder;
      wrapper.puzzle.version = 2;
      const result = parseBuilderSnapshot(JSON.stringify(wrapper));
      expect(result).not.toBeNull();
      expect(result?.symmetries).toEqual([]);
    });

    it('parseBuilderSnapshot: an invalid wrapper symmetries field rejects the blob whole (bad kind, duplicate, non-array)', () => {
      const state = makeBuilderState(19, { mode: 'fill' });
      const base = JSON.parse(serializeBuilderSnapshot(state)) as Record<string, unknown>;

      const badKind = { ...base, symmetries: ['rot-45'] };
      expect(parseBuilderSnapshot(JSON.stringify(badKind))).toBeNull();

      const duplicate = { ...base, symmetries: ['rot-180', 'rot-180'] };
      expect(parseBuilderSnapshot(JSON.stringify(duplicate))).toBeNull();

      const notArray = { ...base, symmetries: 'rot-180' };
      expect(parseBuilderSnapshot(JSON.stringify(notArray))).toBeNull();
    });

    it('serializeBuilderSnapshot output remains byte-equivalent to a parsePuzzle(serializeIncomplete(...)) round-trip', () => {
      const puzzle = makeAllBlackPuzzle(15, 3);
      const state = makeBuilderState(14, { mode: 'design', puzzle });
      const json = serializeBuilderSnapshot(state);
      const expected = JSON.stringify({
        version: 1,
        kind: 'builder-snapshot',
        puzzle: JSON.parse(serializeIncomplete(puzzle, state.displacedClues, state.symmetries)),
        mode: 'design',
      });
      expect(json).toBe(expected);
    });
  });

  describe('serializePlayerProgress + parsePlayerProgress', () => {
    it('serializePlayerProgress: returns the JSON string for a solving state with player letters', () => {
      const state = makePlayerSolvingState(8);
      const puzzle = Puzzle.withGrid(
        state.puzzle,
        Grid.setCell(
          state.puzzle.grid,
          Row.of(0),
          Col.of(1),
          Cell.setPlayerLetter(Cell.white(), Letter.try('B')!),
        ),
      );
      const stateWithLetter = { ...state, puzzle };
      const json = serializePlayerProgress(stateWithLetter);
      expect(json).not.toBeNull();
      const parsed = JSON.parse(json as string);
      expect(parsed.version).toBe(1);
      expect(parsed.kind).toBe('player-progress');
      expect(parsed.key).toBe(String(state.puzzle.key));
      expect(parsed.gridSize).toBe(Number(state.puzzle.gridSize));
      expect(parsed.playerLetters[0][1]).toBe('B');
      expect(parsed.playerLetters[0][0]).toBeNull();
    });

    it('parsePlayerProgress: round-trips a PlayerProgressBlob built via serializePlayerProgress', () => {
      const state = makePlayerSolvingState(10);
      const puzzle = Puzzle.withGrid(
        state.puzzle,
        Grid.setCell(
          state.puzzle.grid,
          Row.of(0),
          Col.of(1),
          Cell.setPlayerLetter(Cell.white(), Letter.try('B')!),
        ),
      );
      const stateWithLetter = { ...state, puzzle };
      const json = serializePlayerProgress(stateWithLetter);
      const result = parsePlayerProgress(json as string);
      expect(result).not.toBeNull();
      const blob = result as PlayerProgressBlob;
      expect(blob.key).toBe(state.puzzle.key);
      expect(blob.gridSize).toBe(state.puzzle.gridSize);
      expect(blob.playerLetters[0]![1]).toBe(Letter.try('B'));
      expect(blob.playerLetters[0]![0]).toBeNull();
    });
  });

  describe('serializePlayerSession + parsePlayerSession', () => {
    it('serializePlayerSession: output JSON has version=1, kind="player-session", and an embedded complete puzzle', () => {
      const puzzle = makeCompletePuzzle(20);
      const json = serializePlayerSession(puzzle);
      const parsed = JSON.parse(json);
      expect(parsed.version).toBe(1);
      expect(parsed.kind).toBe('player-session');
      expect(parsed.puzzle.type).toBe('complete');
      expect(parsed.puzzle.key).toBe(String(puzzle.key));
    });

    it('serializePlayerSession: player letters are not serialized (round-trip puzzle has no playerLetter carry-over)', () => {
      const base = makeCompletePuzzle(21);
      const withPlayerLetter = Puzzle.withGrid(
        base,
        Grid.setCell(
          base.grid,
          Row.of(0),
          Col.of(0),
          Cell.setPlayerLetter(base.grid[0]![0]!, Letter.try('A')),
        ),
      );
      expect(withPlayerLetter.grid[0]![0]!.playerLetter).toBe(Letter.try('A'));

      const result = parsePlayerSession(serializePlayerSession(withPlayerLetter));
      expect(result).not.toBeNull();
      const parsed = result as PuzzleType;
      for (const row of parsed.grid) {
        for (const cell of row) {
          expect(cell.playerLetter).toBeNull();
        }
      }
      expect(parsed.grid[0]![0]!.playerLetter).toBeNull();
    });

    it('parsePlayerSession: round-trips a Puzzle built via serializePlayerSession (same key, gridSize, word count, title)', () => {
      const puzzle = makeCompletePuzzle(22);
      const result = parsePlayerSession(serializePlayerSession(puzzle));
      expect(result).not.toBeNull();
      const parsed = result as PuzzleType;
      expect(parsed.key).toBe(puzzle.key);
      expect(parsed.gridSize).toBe(puzzle.gridSize);
      expect(parsed.words).toHaveLength(puzzle.words.length);
      expect(parsed.title).toBe(puzzle.title);
    });

    it('parsePlayerSession: returns null on malformed JSON (no warn — codec is silent)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect(parsePlayerSession('not json')).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('parsePlayerSession: returns null when shape.kind is not "player-session" (no warn)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const blob = JSON.stringify({ version: 1, kind: 'wrong-kind', puzzle: {} });
      expect(parsePlayerSession(blob)).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('parsePlayerSession: returns null when shape.version is not 1 (no warn)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const blob = JSON.stringify({ version: 2, kind: 'player-session', puzzle: {} });
      expect(parsePlayerSession(blob)).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('parsePlayerSession: returns null when the embedded puzzle fails parsePuzzleShape (no warn)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const blob = JSON.stringify({
        version: 1,
        kind: 'player-session',
        puzzle: {
          version: 1,
          type: 'complete',
          key: 'not-a-uuid',
          gridSize: 5,
          title: '',
          author: '',
          grid: [],
          words: [],
        },
      });
      expect(parsePlayerSession(blob)).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('parsePlayerSession: returns null when the embedded puzzle is incomplete (fileType "incomplete" — no warn)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const blob = JSON.stringify({
        version: 1,
        kind: 'player-session',
        puzzle: serializeIncompleteShape(makeAllBlackPuzzle(23, 3), [], []),
      });
      expect(parsePlayerSession(blob)).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });
  });

  describe('serializeAppSettings + parseAppSettings', () => {
    it('serializeAppSettings + parseAppSettings: round-trip all three theme values through a version=1, kind="app-settings" blob', () => {
      const themes: SettingsState['theme'][] = ['light', 'dark', 'system'];
      for (const theme of themes) {
        const settings: SettingsState = { theme };
        const blob = serializeAppSettings(settings);
        const parsedJson = JSON.parse(blob);
        expect(parsedJson.version).toBe(1);
        expect(parsedJson.kind).toBe('app-settings');
        expect(parsedJson.theme).toBe(theme);
        expect(parseAppSettings(blob)).toEqual(settings);
      }
    });

    it('parseAppSettings: returns null on malformed JSON (no warn — codec is silent)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect(parseAppSettings('not json')).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('parseAppSettings: returns null when the parsed value is not an object (no warn)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect(parseAppSettings(JSON.stringify(null))).toBeNull();
      expect(parseAppSettings(JSON.stringify(42))).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('parseAppSettings: returns null when shape.kind is not "app-settings" (no warn)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const blob = JSON.stringify({ version: 1, kind: 'wrong-kind', theme: 'dark' });
      expect(parseAppSettings(blob)).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('parseAppSettings: returns null when shape.version is not 1 (no warn)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const blob = JSON.stringify({ version: 2, kind: 'app-settings', theme: 'dark' });
      expect(parseAppSettings(blob)).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('parseAppSettings: returns null when theme is not one of the three literals (no warn)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const blob = JSON.stringify({ version: 1, kind: 'app-settings', theme: 'blue' });
      expect(parseAppSettings(blob)).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('parseAppSettings: returns null when theme is missing (no warn)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const blob = JSON.stringify({ version: 1, kind: 'app-settings' });
      expect(parseAppSettings(blob)).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });
  });

  describe('persistenceCodec: no console.warn on parse failures', () => {
    const invalidBuilderBlobs = [
      { name: 'malformed JSON', blob: 'not json' },
      { name: 'wrong kind', blob: JSON.stringify({ version: 1, kind: 'wrong-kind', puzzle: {}, mode: 'design' }) },
      { name: 'wrong version', blob: JSON.stringify({ version: 2, kind: 'builder-snapshot', puzzle: {}, mode: 'design' }) },
      {
        name: 'embedded puzzle fails parse',
        blob: JSON.stringify({
          version: 1,
          kind: 'builder-snapshot',
          puzzle: {
            version: 1,
            type: 'incomplete',
            key: 'not-a-uuid',
            gridSize: 5,
            title: '',
            author: '',
            grid: [],
            words: [],
            displacedClues: [],
          },
          mode: 'design',
        }),
      },
      {
        name: 'invalid mode',
        blob: JSON.stringify({
          version: 1,
          kind: 'builder-snapshot',
          puzzle: JSON.parse(serializeIncomplete(makeAllBlackPuzzle(7, 3), [], [])),
          mode: 'invalid',
        }),
      },
    ];

    const invalidPlayerBlobs = [
      { name: 'malformed JSON', blob: 'not json' },
      {
        name: 'wrong kind',
        blob: JSON.stringify({
          version: 1,
          kind: 'player-progress-wrong',
          key: '00000000-0000-4000-8000-000000000000',
          gridSize: 5,
          playerLetters: [],
        }),
      },
      {
        name: 'playerLetters missing',
        blob: JSON.stringify({ version: 1, kind: 'player-progress', key: '00000000-0000-4000-8000-000000000000', gridSize: 5 }),
      },
      {
        name: 'playerLetters not an array',
        blob: JSON.stringify({
          version: 1,
          kind: 'player-progress',
          key: '00000000-0000-4000-8000-000000000000',
          gridSize: 5,
          playerLetters: 'letters',
        }),
      },
      {
        name: 'row not an array',
        blob: JSON.stringify({
          version: 1,
          kind: 'player-progress',
          key: '00000000-0000-4000-8000-000000000000',
          gridSize: 5,
          playerLetters: [42],
        }),
      },
      {
        name: 'cell neither null nor string',
        blob: JSON.stringify({
          version: 1,
          kind: 'player-progress',
          key: '00000000-0000-4000-8000-000000000000',
          gridSize: 5,
          playerLetters: [[42, null], [null, null]],
        }),
      },
      {
        name: 'cell string fails Letter.try',
        blob: JSON.stringify({
          version: 1,
          kind: 'player-progress',
          key: '00000000-0000-4000-8000-000000000000',
          gridSize: 2,
          playerLetters: [['@', null], [null, null]],
        }),
      },
      {
        name: 'invalid PuzzleKey',
        blob: JSON.stringify({
          version: 1,
          kind: 'player-progress',
          key: 'not-a-uuid',
          gridSize: 2,
          playerLetters: [[null, null], [null, null]],
        }),
      },
    ];

    it('parseBuilderSnapshot: returns null on malformed JSON (no warn — codec is silent)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect(parseBuilderSnapshot('not json')).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('parseBuilderSnapshot: returns null when shape.kind is not "builder-snapshot" (no warn)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const blob = JSON.stringify({ version: 1, kind: 'wrong-kind', puzzle: {}, mode: 'design' });
      expect(parseBuilderSnapshot(blob)).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('parseBuilderSnapshot: returns null when shape.version is not 1 (no warn)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const blob = JSON.stringify({ version: 2, kind: 'builder-snapshot', puzzle: {}, mode: 'design' });
      expect(parseBuilderSnapshot(blob)).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('parseBuilderSnapshot: returns null when embedded puzzle fails to parse (no warn)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const blob = JSON.stringify({
        version: 1,
        kind: 'builder-snapshot',
        puzzle: {
          version: 1,
          type: 'incomplete',
          key: 'not-a-uuid',
          gridSize: 5,
          title: '',
          author: '',
          grid: [],
          words: [],
          displacedClues: [],
        },
        mode: 'design',
      });
      expect(parseBuilderSnapshot(blob)).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('parseBuilderSnapshot: returns null when mode is neither "design" nor "fill" (no warn)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const blob = JSON.stringify({
        version: 1,
        kind: 'builder-snapshot',
        puzzle: JSON.parse(serializeIncomplete(makeAllBlackPuzzle(7, 3), [], [])),
        mode: 'invalid',
      });
      expect(parseBuilderSnapshot(blob)).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('parsePlayerProgress: returns null on malformed JSON (no warn — codec is silent)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect(parsePlayerProgress('not json')).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('parsePlayerProgress: returns null when shape.kind is not "player-progress" (no warn)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const blob = JSON.stringify({
        version: 1,
        kind: 'player-progress-wrong',
        key: '00000000-0000-4000-8000-000000000000',
        gridSize: 5,
        playerLetters: [],
      });
      expect(parsePlayerProgress(blob)).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('parsePlayerProgress: returns null when playerLetters is missing or not an array (no warn)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const missing = JSON.stringify({
        version: 1,
        kind: 'player-progress',
        key: '00000000-0000-4000-8000-000000000000',
        gridSize: 5,
      });
      const notArray = JSON.stringify({
        version: 1,
        kind: 'player-progress',
        key: '00000000-0000-4000-8000-000000000000',
        gridSize: 5,
        playerLetters: 'letters',
      });
      expect(parsePlayerProgress(missing)).toBeNull();
      expect(parsePlayerProgress(notArray)).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('parsePlayerProgress: returns null when a row is not an array (no warn)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const blob = JSON.stringify({
        version: 1,
        kind: 'player-progress',
        key: '00000000-0000-4000-8000-000000000000',
        gridSize: 5,
        playerLetters: [42],
      });
      expect(parsePlayerProgress(blob)).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('parsePlayerProgress: returns null when a cell is neither null nor a string (no warn)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const blob = JSON.stringify({
        version: 1,
        kind: 'player-progress',
        key: '00000000-0000-4000-8000-000000000000',
        gridSize: 5,
        playerLetters: [[42, null], [null, null]],
      });
      expect(parsePlayerProgress(blob)).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('parsePlayerProgress: returns null when a cell string fails Letter.try (no warn)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const blob = JSON.stringify({
        version: 1,
        kind: 'player-progress',
        key: '00000000-0000-4000-8000-000000000000',
        gridSize: 2,
        playerLetters: [['@', null], [null, null]],
      });
      expect(parsePlayerProgress(blob)).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('parsePlayerProgress: rejects PuzzleKey values that are not a v4 UUID via PuzzleKey.try (no warn)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const blob = JSON.stringify({
        version: 1,
        kind: 'player-progress',
        key: 'not-a-uuid',
        gridSize: 2,
        playerLetters: [[null, null], [null, null]],
      });
      expect(parsePlayerProgress(blob)).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('parsePlayerProgress: returns null when playerLetters has fewer rows than gridSize (no warn)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const blob = JSON.stringify({
        version: 1,
        kind: 'player-progress',
        key: '00000000-0000-4000-8000-000000000000',
        gridSize: 2,
        playerLetters: [['A', 'B']],
      });
      expect(parsePlayerProgress(blob)).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('parsePlayerProgress: returns null when playerLetters has more rows than gridSize (no warn)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const blob = JSON.stringify({
        version: 1,
        kind: 'player-progress',
        key: '00000000-0000-4000-8000-000000000000',
        gridSize: 2,
        playerLetters: [
          ['A', 'B'],
          ['C', 'D'],
          ['E', 'F'],
        ],
      });
      expect(parsePlayerProgress(blob)).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('parsePlayerProgress: returns null when a row has fewer cells than gridSize (no warn)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const blob = JSON.stringify({
        version: 1,
        kind: 'player-progress',
        key: '00000000-0000-4000-8000-000000000000',
        gridSize: 2,
        playerLetters: [['A'], ['B']],
      });
      expect(parsePlayerProgress(blob)).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('parsePlayerProgress: returns null when a row has more cells than gridSize (no warn)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const blob = JSON.stringify({
        version: 1,
        kind: 'player-progress',
        key: '00000000-0000-4000-8000-000000000000',
        gridSize: 2,
        playerLetters: [
          ['A', 'B', 'C'],
          ['D', 'E', 'F'],
        ],
      });
      expect(parsePlayerProgress(blob)).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('parsePlayerProgress: returns null when playerLetters is ragged (mixed row lengths vs gridSize) (no warn)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const blob = JSON.stringify({
        version: 1,
        kind: 'player-progress',
        key: '00000000-0000-4000-8000-000000000000',
        gridSize: 2,
        playerLetters: [
          ['A', 'B'],
          ['C'],
        ],
      });
      expect(parsePlayerProgress(blob)).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('persistenceCodec: tests assert no console.warn fired by parsing failures (spy on console.warn, expect not called)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      for (const { blob } of invalidBuilderBlobs) {
        expect(parseBuilderSnapshot(blob)).toBeNull();
      }
      for (const { blob } of invalidPlayerBlobs) {
        expect(parsePlayerProgress(blob)).toBeNull();
      }
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });
  });
});
