import { describe, it, expect, vi } from 'vitest';
import { createInitialAppState } from '../../../src/ui/bindings/boot';
import type { AppPorts, AppDeps } from '../../../src/ui/bindings/appStore.svelte';
import { InMemoryStoragePort } from '../../fakes/InMemoryStoragePort';
import { StubDownloadPort } from '../../fakes/StubDownloadPort';
import { SeededRng } from '../../fakes/SeededRng';
import { FakeClock } from '../../fakes/FakeClock';
import { BuilderState } from '../../../src/builder/state/state';
import { DEFAULT_SETTINGS } from '../../../src/app/state/settings';
import { serializeBuilderSnapshot, serializePlayerSession, serializeAppSettings } from '../../../src/ui/bindings/persistenceCodec';
import { GridSize } from '../../../src/domain/grid/GridSize';
import { PuzzleKey } from '../../../src/domain/puzzle/PuzzleKey';
import { DisplacedClue } from '../../../src/domain/builder/DisplacedClue';
import { Puzzle } from '../../../src/domain/puzzle/Puzzle';
import { Title } from '../../../src/domain/puzzle/Title';
import { Author } from '../../../src/domain/puzzle/Author';
import { Cell } from '../../../src/domain/grid/Cell';
import { Grid } from '../../../src/domain/grid/Grid';
import { Row } from '../../../src/domain/grid/Row';
import { Col } from '../../../src/domain/grid/Col';
import { Letter } from '../../../src/domain/letter/Letter';
import { WordDerivation } from '../../../src/domain/word/WordDerivation';
import { Numbering } from '../../../src/domain/word/Numbering';
import { serializeComplete } from '../../../src/domain/format/v1Json';
import type { Rng } from '../../../src/domain/rng/Rng';
import type { SymmetryKind } from '../../../src/domain/grid/Symmetry';

function makeRng(seed: number): SeededRng {
  return new SeededRng(seed);
}

function makePorts(storage: InMemoryStoragePort): AppPorts {
  return {
    storage,
    download: new StubDownloadPort(),
    filePick: {
      pickFile: async () => ({ kind: 'picked' as const, text: '' }),
      readDroppedFile: async () => ({ kind: 'read' as const, text: '' }),
    },
    urlLoad: { load: async () => ({ kind: 'failed', error: new Error('url load stub') }) },
  };
}

function makeDeps(rng: Rng): AppDeps {
  return { rng, now: () => new FakeClock(0).now() };
}

class CountingRng implements Rng {
  count = 0;

  nextInt(n: number): number {
    void n;
    this.count++;
    return 0;
  }
}

class SessionFailingStorage extends InMemoryStoragePort {
  loadPlayerSession(): { kind: 'failed'; error: Error } {
    return { kind: 'failed', error: new Error('session read failed') };
  }
}

function makeBuilderSnapshot(
  mode: 'design' | 'fill',
  seed: number,
  withDisplacedClue = false,
): { blob: string; state: ReturnType<typeof BuilderState.blank> } {
  const rng = makeRng(seed);
  const key = PuzzleKey.generate(rng);
  let state = BuilderState.blank(GridSize.of(5), key);
  if (withDisplacedClue) {
    const clue = DisplacedClue.create(rng, 'saved clue', 'down');
    state = { ...state, displacedClues: [clue] };
  }
  state = { ...state, mode };
  return { blob: serializeBuilderSnapshot(state), state };
}

function makeCompletePuzzle(seed: number, size: number) {
  const rng = makeRng(seed);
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
  return puzzle;
}

describe('boot.ts', () => {
  it('storage returns absent → returns blank AppState', () => {
    const storage = new InMemoryStoragePort();
    const deps = makeDeps(makeRng(1));
    const state = createInitialAppState(makePorts(storage), deps);

    expect(state.route).toBe('landing');
    expect(state.player.phase).toBe('import');
    expect(state.builder.cursor).toBeNull();
    expect(state.builder.subMode.kind).toBe('none');
    expect(state.builder.puzzle.key).not.toBe(
      PuzzleKey.try('00000000-0000-4000-8000-000000000000')!,
    );
  });

  it('storage returns failed → blank', () => {
    const storage = new InMemoryStoragePort();
    storage.simulateFailure = new Error('load failed');
    const deps = makeDeps(makeRng(2));
    const state = createInitialAppState(makePorts(storage), deps);

    expect(state.route).toBe('landing');
    expect(state.player.phase).toBe('import');
    expect(state.builder.cursor).toBeNull();
    expect(state.builder.subMode.kind).toBe('none');
  });

  it('storage returns loaded with valid fill-mode snapshot → builder has snap.puzzle, snap.displacedClues, snap.mode; subMode.kind "none"; cursor null; player always importScreen', () => {
    const storage = new InMemoryStoragePort();
    const { blob, state: snapState } = makeBuilderSnapshot('fill', 3, true);
    storage.saveBuilder(blob);

    const deps = makeDeps(makeRng(4));
    const state = createInitialAppState(makePorts(storage), deps);

    expect(state.builder.puzzle.key).toBe(snapState.puzzle.key);
    expect(state.builder.mode).toBe('fill');
    expect(state.builder.displacedClues).toHaveLength(1);
    expect(state.builder.displacedClues[0]?.clue).toBe('saved clue');
    expect(state.builder.subMode.kind).toBe('none');
    expect(state.builder.cursor).toBeNull();
    expect(state.player.phase).toBe('import');
    expect(state.route).toBe('landing');
  });

  it('storage returns loaded with valid design-mode snapshot → same restoration with mode "design"', () => {
    const storage = new InMemoryStoragePort();
    const { blob, state: snapState } = makeBuilderSnapshot('design', 5, true);
    storage.saveBuilder(blob);

    const deps = makeDeps(makeRng(6));
    const state = createInitialAppState(makePorts(storage), deps);

    expect(state.builder.puzzle.key).toBe(snapState.puzzle.key);
    expect(state.builder.mode).toBe('design');
    expect(state.builder.displacedClues).toHaveLength(1);
    expect(state.builder.subMode.kind).toBe('none');
    expect(state.builder.cursor).toBeNull();
    expect(state.player.phase).toBe('import');
  });

  it('snapshot blob has subMode "join" (legacy / hostile) → ignored; subMode.kind "none"', () => {
    const storage = new InMemoryStoragePort();
    const { blob } = makeBuilderSnapshot('fill', 7);
    const parsed = JSON.parse(blob);
    parsed.subMode = 'join';
    storage.saveBuilder(JSON.stringify(parsed));

    const deps = makeDeps(makeRng(8));
    const state = createInitialAppState(makePorts(storage), deps);

    expect(state.builder.mode).toBe('fill');
    expect(state.builder.subMode.kind).toBe('none');
  });

  it('corrupt JSON snapshot → blank', () => {
    const storage = new InMemoryStoragePort();
    storage.saveBuilder('not valid json');

    const deps = makeDeps(makeRng(9));
    const state = createInitialAppState(makePorts(storage), deps);

    expect(state.builder.subMode.kind).toBe('none');
    expect(state.player.phase).toBe('import');
  });

  it('snapshot parses but is complete (fileType !== "incomplete") → blank', () => {
    const storage = new InMemoryStoragePort();
    const puzzle = makeCompletePuzzle(11, 3);
    const wrapper = {
      version: 1,
      kind: 'builder-snapshot',
      puzzle: JSON.parse(serializeComplete(puzzle)),
      mode: 'fill',
    };
    storage.saveBuilder(JSON.stringify(wrapper));

    const deps = makeDeps(makeRng(12));
    const state = createInitialAppState(makePorts(storage), deps);

    expect(state.builder.subMode.kind).toBe('none');
    expect(state.player.phase).toBe('import');
  });

  it('boot reload mints typingFocusSeq 0', () => {
    const storage = new InMemoryStoragePort();
    const { blob } = makeBuilderSnapshot('fill', 14);
    storage.saveBuilder(blob);

    const deps = makeDeps(makeRng(15));
    const state = createInitialAppState(makePorts(storage), deps);

    expect(state.builder.typingFocusSeq).toBe(0);
  });

  it('rng is called exactly once on the blank path', () => {
    const storage = new InMemoryStoragePort();
    const rng = new CountingRng();
    const deps = makeDeps(rng);
    createInitialAppState(makePorts(storage), deps);

    // PuzzleKey.generate delegates to uuidv4, which draws 16 bytes from the rng.
    expect(rng.count).toBe(16);
  });

  it('rng is NOT called on the loaded-snapshot path', () => {
    const storage = new InMemoryStoragePort();
    const { blob } = makeBuilderSnapshot('fill', 13);
    storage.saveBuilder(blob);

    const rng = new CountingRng();
    const deps = makeDeps(rng);
    createInitialAppState(makePorts(storage), deps);

    expect(rng.count).toBe(0);
  });

  it('player session blob present → player restored to solving phase with the session puzzle (key, gridSize, title)', () => {
    const storage = new InMemoryStoragePort();
    const base = makeCompletePuzzle(21, 3);
    const puzzle = Puzzle.withMetadata(base, Title.of('Session puzzle'), Author.of('Session author'));
    storage.savePlayerSession(serializePlayerSession(puzzle));

    const state = createInitialAppState(makePorts(storage), makeDeps(makeRng(22)));

    expect(state.route).toBe('landing');
    expect(state.player.phase).toBe('solving');
    if (state.player.phase !== 'solving') throw new Error('expected solving phase');
    expect(state.player.puzzle.key).toBe(puzzle.key);
    expect(state.player.puzzle.gridSize).toBe(puzzle.gridSize);
    expect(state.player.puzzle.title).toBe(puzzle.title);
  });

  it('player session restored → solving state is pristine (cursor null, checkResult null, anagram null, typingFocusSeq 0)', () => {
    const storage = new InMemoryStoragePort();
    const puzzle = makeCompletePuzzle(23, 4);
    storage.savePlayerSession(serializePlayerSession(puzzle));

    const state = createInitialAppState(makePorts(storage), makeDeps(makeRng(24)));

    expect(state.player.phase).toBe('solving');
    if (state.player.phase !== 'solving') throw new Error('expected solving phase');
    expect(state.player.cursor).toBeNull();
    expect(state.player.checkResult).toBeNull();
    expect(state.player.anagram).toBeNull();
    expect(state.player.typingFocusSeq).toBe(0);
  });

  it('player session restored → builder restore unaffected (snapshot builder still wins its own slot)', () => {
    const storage = new InMemoryStoragePort();
    const { blob, state: snapState } = makeBuilderSnapshot('fill', 25, true);
    storage.saveBuilder(blob);
    const puzzle = makeCompletePuzzle(26, 3);
    storage.savePlayerSession(serializePlayerSession(puzzle));

    const state = createInitialAppState(makePorts(storage), makeDeps(makeRng(27)));

    expect(state.builder.puzzle.key).toBe(snapState.puzzle.key);
    expect(state.builder.mode).toBe('fill');
    expect(state.builder.displacedClues[0]?.clue).toBe('saved clue');
    expect(state.player.phase).toBe('solving');
    if (state.player.phase !== 'solving') throw new Error('expected solving phase');
    expect(state.player.puzzle.key).toBe(puzzle.key);
    expect(state.route).toBe('landing');
  });

  it('player session absent → player stays importScreen', () => {
    const storage = new InMemoryStoragePort();
    const { blob, state: snapState } = makeBuilderSnapshot('fill', 28);
    storage.saveBuilder(blob);

    const state = createInitialAppState(makePorts(storage), makeDeps(makeRng(29)));

    expect(state.player.phase).toBe('import');
    expect(state.builder.puzzle.key).toBe(snapState.puzzle.key);
  });

  it('player session corrupt JSON → player importScreen, builder unaffected (silently discarded)', () => {
    const storage = new InMemoryStoragePort();
    const { blob, state: snapState } = makeBuilderSnapshot('fill', 30);
    storage.saveBuilder(blob);
    storage.savePlayerSession('not valid json');

    const state = createInitialAppState(makePorts(storage), makeDeps(makeRng(31)));

    expect(state.player.phase).toBe('import');
    expect(state.builder.puzzle.key).toBe(snapState.puzzle.key);
    expect(state.toasts).toHaveLength(0);
  });

  it('player session with wrong kind field → player importScreen', () => {
    const storage = new InMemoryStoragePort();
    const puzzle = makeCompletePuzzle(32, 3);
    const parsed = JSON.parse(serializePlayerSession(puzzle));
    parsed.kind = 'player-progress';
    storage.savePlayerSession(JSON.stringify(parsed));

    const state = createInitialAppState(makePorts(storage), makeDeps(makeRng(33)));

    expect(state.player.phase).toBe('import');
  });

  it('player session embedding an incomplete puzzle → player importScreen', () => {
    const storage = new InMemoryStoragePort();
    const puzzle = makeCompletePuzzle(34, 3);
    const embedded = JSON.parse(serializeComplete(puzzle));
    embedded.type = 'incomplete';
    embedded.displacedClues = [];
    storage.savePlayerSession(
      JSON.stringify({ version: 1, kind: 'player-session', puzzle: embedded }),
    );

    const state = createInitialAppState(makePorts(storage), makeDeps(makeRng(35)));

    expect(state.player.phase).toBe('import');
  });

  it('storage loadPlayerSession returns failed → player importScreen (boot silent)', () => {
    const storage = new SessionFailingStorage();
    const { blob, state: snapState } = makeBuilderSnapshot('fill', 36);
    storage.saveBuilder(blob);

    const state = createInitialAppState(makePorts(storage), makeDeps(makeRng(37)));

    expect(state.player.phase).toBe('import');
    expect(state.builder.puzzle.key).toBe(snapState.puzzle.key);
    expect(state.toasts).toHaveLength(0);
  });

  it('boot restore wires symmetries from the embedded v5 builder section', () => {
    const storage = new InMemoryStoragePort();
    const selection: SymmetryKind[] = ['rot-90', 'mirror-diagonal'];
    const { blob } = makeBuilderSnapshot('fill', 40);
    const parsed = JSON.parse(blob);
    parsed.puzzle.builder = { symmetries: selection };
    storage.saveBuilder(JSON.stringify(parsed));

    const state = createInitialAppState(makePorts(storage), makeDeps(makeRng(41)));

    expect(state.builder.symmetries).toEqual(selection);

    // The corrupt path boots blank, whose selection is empty.
    const corruptStorage = new InMemoryStoragePort();
    corruptStorage.saveBuilder('not valid json');
    const corruptState = createInitialAppState(makePorts(corruptStorage), makeDeps(makeRng(42)));
    expect(corruptState.builder.symmetries).toEqual([]);
  });

  it('boot restore wires symmetries from an interim v4-era snapshot\'s wrapper field', () => {
    const storage = new InMemoryStoragePort();
    const selection: SymmetryKind[] = ['rot-180', 'mirror-vertical'];
    const { blob } = makeBuilderSnapshot('fill', 43);
    const parsed = JSON.parse(blob);
    // Interim (v4-era) blob shape: the wrapper carries the selection; the
    // embedded puzzle is a v4 shape with no builder section.
    parsed.symmetries = selection;
    parsed.puzzle.version = 4;
    delete parsed.puzzle.builder;
    storage.saveBuilder(JSON.stringify(parsed));

    const state = createInitialAppState(makePorts(storage), makeDeps(makeRng(44)));

    expect(state.builder.symmetries).toEqual(selection);
  });

  it('session restore draws no rng beyond the builder path (loaded-snapshot + session path: rng.count stays 0)', () => {
    const storage = new InMemoryStoragePort();
    const { blob } = makeBuilderSnapshot('fill', 38);
    storage.saveBuilder(blob);
    const puzzle = makeCompletePuzzle(39, 3);
    storage.savePlayerSession(serializePlayerSession(puzzle));

    const rng = new CountingRng();
    const deps = makeDeps(rng);
    createInitialAppState(makePorts(storage), deps);

    expect(rng.count).toBe(0);
  });

  it('boot: a valid app-settings blob restores the theme', () => {
    const storage = new InMemoryStoragePort();
    storage.saveAppSettings(serializeAppSettings({ theme: 'dark' }));

    const blankPath = createInitialAppState(makePorts(storage), makeDeps(makeRng(50)));
    expect(blankPath.settings).toEqual({ theme: 'dark' });

    // The restored literal return carries the parsed value too — it must win
    // over blank's default on both boot shapes.
    const { blob } = makeBuilderSnapshot('fill', 51);
    storage.saveBuilder(blob);
    const restoredPath = createInitialAppState(makePorts(storage), makeDeps(makeRng(52)));
    expect(restoredPath.settings).toEqual({ theme: 'dark' });
  });

  it('boot: absent settings collapse to DEFAULT_SETTINGS', () => {
    const storage = new InMemoryStoragePort();

    const state = createInitialAppState(makePorts(storage), makeDeps(makeRng(53)));

    expect(state.settings).toEqual(DEFAULT_SETTINGS);
  });

  it('boot: a corrupt settings blob collapses to DEFAULT_SETTINGS silently', () => {
    const storage = new InMemoryStoragePort();
    storage.saveAppSettings('not valid app-settings json');
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const state = createInitialAppState(makePorts(storage), makeDeps(makeRng(54)));

    // No warn: the port warns only on load failures; boot discards quietly —
    // the builder-snapshot recovery idiom.
    expect(state.settings).toEqual(DEFAULT_SETTINGS);
    expect(warnSpy).not.toHaveBeenCalled();

    warnSpy.mockRestore();
  });

  it('boot: settingsOpen is false on every boot shape', () => {
    const blankStorage = new InMemoryStoragePort();
    const blankState = createInitialAppState(makePorts(blankStorage), makeDeps(makeRng(55)));
    expect(blankState.settingsOpen).toBe(false);

    const restoredStorage = new InMemoryStoragePort();
    const { blob } = makeBuilderSnapshot('fill', 56);
    restoredStorage.saveBuilder(blob);
    const restoredState = createInitialAppState(makePorts(restoredStorage), makeDeps(makeRng(57)));
    expect(restoredState.settingsOpen).toBe(false);
  });
});
