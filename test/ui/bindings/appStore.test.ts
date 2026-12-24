import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AppState } from '../../../src/app/state/state';
import type { AppState as AppStateType } from '../../../src/app/state/state';
import type { BuilderIntent } from '../../../src/builder/state/intents';
import { createAppStore, type AppPorts, type AppStore } from '../../../src/ui/bindings/appStore.svelte';
import { serializePlayerProgress, parsePlayerProgress, parsePlayerSession, serializeAppSettings } from '../../../src/ui/bindings/persistenceCodec';
import { PlayerState } from '../../../src/player/state/state';
import { InMemoryStoragePort } from '../../fakes/InMemoryStoragePort';
import { StubDownloadPort } from '../../fakes/StubDownloadPort';
import { SeededRng } from '../../fakes/SeededRng';
import { FakeClock } from '../../fakes/FakeClock';
import { GridSize } from '../../../src/domain/grid/GridSize';
import { PuzzleKey } from '../../../src/domain/puzzle/PuzzleKey';
import { Puzzle } from '../../../src/domain/puzzle/Puzzle';
import { Cell } from '../../../src/domain/grid/Cell';
import { Grid } from '../../../src/domain/grid/Grid';
import { Row } from '../../../src/domain/grid/Row';
import { Col } from '../../../src/domain/grid/Col';
import { Letter } from '../../../src/domain/letter/Letter';
import { WordDerivation } from '../../../src/domain/word/WordDerivation';
import { Numbering } from '../../../src/domain/word/Numbering';
import { serializeComplete } from '../../../src/domain/format/v1Json';
import type { Puzzle as PuzzleType } from '../../../src/domain/puzzle/Puzzle';
import { whiteGrid } from '../../helpers/whiteGrid';

function makeRng(seed: number): SeededRng {
  return new SeededRng(seed);
}

function makeCompletePuzzle(seed: number, size: number): PuzzleType {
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

function makeBlankAppState(seed: number): AppStateType {
  const rng = makeRng(seed);
  const key = PuzzleKey.generate(rng);
  // Explicit white canvas: the fresh builder state mints an all-black grid,
  // but these store tests manufacture non-blank state by typing into white
  // cells.
  const blank = AppState.blank(GridSize.of(15), key);
  const grid = whiteGrid(GridSize.of(15));
  return {
    ...blank,
    builder: {
      ...blank.builder,
      puzzle: Puzzle.withWords(
        Puzzle.withGrid(blank.builder.puzzle, grid),
        Numbering.assign(grid, WordDerivation.derive(grid)),
      ),
    },
  };
}

describe('appStore.svelte.ts', () => {
  let inMemoryStorage: InMemoryStoragePort;
  let stubDownload: StubDownloadPort;
  let seededRng: SeededRng;
  let fakeClock: FakeClock;
  let ports: AppPorts;
  let store: AppStore;

  function makePorts(): AppPorts {
    return { storage: inMemoryStorage, download: stubDownload, filePick: { pickFile: async () => ({ kind: 'picked', text: '' }), readDroppedFile: async () => ({ kind: 'read', text: '' }) }, urlLoad: { load: async () => ({ kind: 'failed', error: new Error('url load stub') }) } };
  }

  beforeEach(() => {
    vi.useFakeTimers();
    inMemoryStorage = new InMemoryStoragePort();
    stubDownload = new StubDownloadPort();
    seededRng = makeRng(42);
    fakeClock = new FakeClock(0);
    ports = makePorts();

    const initial = makeBlankAppState(42);
    store = createAppStore(
      initial,
      { rng: seededRng, now: () => fakeClock.now() },
      ports,
    );
    store.dispatch({ kind: 'navigate', route: 'build' });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('appStore: the store exposes the initial state slices it was created with', () => {
    const initial = makeBlankAppState(42);
    const store = createAppStore(
      initial,
      { rng: seededRng, now: () => fakeClock.now() },
      ports,
    );
    expect(store.getBuilder()).toBe(initial.builder);
    expect(store.getPlayer()).toBe(initial.player);
    expect(store.getRoute()).toBe(initial.route);
  });

  it('appStore: dispatch navigate route → getRoute() reflects "build" / "play" / "landing"', () => {
    store.dispatch({ kind: 'navigate', route: 'build' });
    expect(store.getRoute()).toBe('build');

    store.dispatch({ kind: 'navigate', route: 'play' });
    expect(store.getRoute()).toBe('play');

    store.dispatch({ kind: 'navigate', route: 'landing' });
    expect(store.getRoute()).toBe('landing');
  });

  it('appStore: onRouteChange fires once with the new route on a navigate dispatch', () => {
    const onRouteChange = vi.fn();
    const freshStore = createAppStore(
      makeBlankAppState(42),
      { rng: seededRng, now: () => fakeClock.now() },
      ports,
      { onRouteChange },
    );

    freshStore.dispatch({ kind: 'navigate', route: 'build' });

    expect(onRouteChange).toHaveBeenCalledTimes(1);
    expect(onRouteChange).toHaveBeenCalledWith('build');
    expect(freshStore.getRoute()).toBe('build');
  });

  it('appStore: onRouteChange does not fire when navigate targets the current route', () => {
    const onRouteChange = vi.fn();
    const freshStore = createAppStore(
      makeBlankAppState(42),
      { rng: seededRng, now: () => fakeClock.now() },
      ports,
      { onRouteChange },
    );
    expect(freshStore.getRoute()).toBe('landing');

    freshStore.dispatch({ kind: 'navigate', route: 'landing' });

    expect(onRouteChange).not.toHaveBeenCalled();
  });

  it('appStore: onRouteChange does not fire for non-route intents', () => {
    const onRouteChange = vi.fn();
    const freshStore = createAppStore(
      makeBlankAppState(42),
      { rng: seededRng, now: () => fakeClock.now() },
      ports,
      { onRouteChange },
    );

    freshStore.dispatch({ target: 'builder', kind: 'switch-to-fill' });

    expect(onRouteChange).not.toHaveBeenCalled();
  });

  it('appStore: dispatch BuilderIntent (e.g., change-grid-size) updates state.builder', () => {
    const beforeGrid = store.getBuilder().puzzle.grid;
    expect(beforeGrid.length).toBe(15);
    expect(beforeGrid[0]!.length).toBe(15);

    const intent: BuilderIntent = { target: 'builder', kind: 'change-grid-size', size: GridSize.of(10) };
    store.dispatch(intent);

    const afterGrid = store.getBuilder().puzzle.grid;
    expect(afterGrid.length).toBe(10);
    expect(afterGrid[0]!.length).toBe(10);
  });

  it('appStore: dispatch PlayerIntent (e.g., import-puzzle with a complete JSON string) updates state.player to solving phase', () => {
    const puzzle = makeCompletePuzzle(7, 3);
    const fileContent = serializeComplete(puzzle);

    store.dispatch({ target: 'player', kind: 'import-puzzle', fileContent });

    const player = store.getPlayer();
    expect(player.phase).toBe('solving');
    if (player.phase !== 'solving') throw new Error('unreachable');
    expect(player.puzzle.key).toBe(puzzle.key);
  });

  it('appStore: a builder reducer that emits a toast event folds via applyEventsToApp — getToasts() grows by one; toast id from ToastId.generate', () => {
    expect(store.getToasts()).toHaveLength(0);

    store.dispatch({ target: 'builder', kind: 'request-import-puzzle', fileContent: 'not valid json' });

    const toasts = store.getToasts();
    expect(toasts).toHaveLength(1);
    expect(toasts[0]).toBeDefined();
    expect(typeof toasts[0]!.id).toBe('string');
    expect(toasts[0]!.reason).toEqual({ code: 'import-parse-failures', messages: ['File is not valid JSON.'] });
  });

  it('appStore: a builder request-* guard emits modal-request event → getModal() populated and getPendingConfirmIntent() populated', () => {
    store.dispatch({ target: 'builder', kind: 'switch-to-fill' });
    const builder = store.getBuilder();
    store.dispatch({ target: 'builder', kind: 'select-cell', cell: Grid.tryCoord(builder.puzzle.grid, 0, 0)! });
    store.dispatch({ target: 'builder', kind: 'type-letter', letter: Letter.try('A')! });

    store.dispatch({ target: 'builder', kind: 'request-switch-to-design' });

    expect(store.getModal()).not.toBeNull();
    expect(store.getModal()?.kind).toBe('confirm-design-switch');
    expect(store.getPendingConfirmIntent()).toEqual({ target: 'builder', kind: 'confirm-switch-to-design' });
  });

  it('appStore: dispatch cancel-modal clears getModal() and getPendingConfirmIntent()', () => {
    store.dispatch({ target: 'builder', kind: 'switch-to-fill' });
    const builder = store.getBuilder();
    store.dispatch({ target: 'builder', kind: 'select-cell', cell: Grid.tryCoord(builder.puzzle.grid, 0, 0)! });
    store.dispatch({ target: 'builder', kind: 'type-letter', letter: Letter.try('A')! });
    store.dispatch({ target: 'builder', kind: 'request-switch-to-design' });

    expect(store.getModal()).not.toBeNull();

    store.dispatch({ kind: 'cancel-modal' });

    expect(store.getModal()).toBeNull();
    expect(store.getPendingConfirmIntent()).toBeNull();
  });

  it('appStore: dispatching a confirm-* intent while a modal is open closes the modal and clears pendingConfirmIntent', () => {
    const initial: AppStateType = {
      ...makeBlankAppState(42),
      modal: { kind: 'confirm-design-switch' },
      pendingConfirmIntent: { target: 'builder', kind: 'confirm-switch-to-design' },
    };
    const storeWithModal = createAppStore(
      initial,
      { rng: seededRng, now: () => fakeClock.now() },
      ports,
    );

    storeWithModal.dispatch({ target: 'builder', kind: 'confirm-switch-to-design' });

    expect(storeWithModal.getModal()).toBeNull();
    expect(storeWithModal.getPendingConfirmIntent()).toBeNull();
  });

  it('appStore: dispatching cancel-modal while a modal is open closes the modal and clears pendingConfirmIntent', () => {
    const initial: AppStateType = {
      ...makeBlankAppState(42),
      modal: { kind: 'confirm-reset-player' },
      pendingConfirmIntent: { target: 'player', kind: 'confirm-reset-player' },
    };
    const storeWithModal = createAppStore(
      initial,
      { rng: seededRng, now: () => fakeClock.now() },
      ports,
    );

    storeWithModal.dispatch({ kind: 'cancel-modal' });

    expect(storeWithModal.getModal()).toBeNull();
    expect(storeWithModal.getPendingConfirmIntent()).toBeNull();
  });

  it('appStore: dispatching a non-modal action while no modal is open leaves modal and pendingConfirmIntent null', () => {
    store.dispatch({ target: 'builder', kind: 'switch-to-fill' });

    expect(store.getModal()).toBeNull();
    expect(store.getPendingConfirmIntent()).toBeNull();
  });

  it('appStore: dispatching a confirm-* intent while no modal is open leaves modal and pendingConfirmIntent null', () => {
    store.dispatch({ target: 'builder', kind: 'confirm-switch-to-design' });

    expect(store.getModal()).toBeNull();
    expect(store.getPendingConfirmIntent()).toBeNull();
    expect(store.getBuilder().mode).toBe('design');
  });

  it('appStore: dispatch dismiss-toast removes the toast by id', () => {
    store.dispatch({ target: 'builder', kind: 'request-import-puzzle', fileContent: 'not valid json' });
    const toast = store.getToasts()[0]!;

    store.dispatch({ kind: 'dismiss-toast', id: toast.id });

    expect(store.getToasts()).toHaveLength(0);
  });

  it('appStore: download event triggers ports.download.download(filename, content) — use StubDownloadPort assertion', () => {
    const puzzle = makeCompletePuzzle(11, 3);
    store.dispatch({ target: 'builder', kind: 'request-import-puzzle', fileContent: serializeComplete(puzzle) });

    store.dispatch({ target: 'builder', kind: 'export-complete' });

    expect(stubDownload.getDownloadCount()).toBe(1);
    const last = stubDownload.getLastDownload();
    expect(last).toBeDefined();
    expect(last!.filename).toContain('complete');
    expect(last!.content).toContain(puzzle.key);
  });

  it('appStore: download failure surfaces an error toast (StubDownloadPort injected to return Error)', () => {
    const puzzle = makeCompletePuzzle(11, 3);
    store.dispatch({ target: 'builder', kind: 'request-import-puzzle', fileContent: serializeComplete(puzzle) });

    stubDownload.nextDownloadError = new Error('boom');
    store.dispatch({ target: 'builder', kind: 'export-complete' });

    expect(stubDownload.getDownloadCount()).toBe(1);
    const toasts = store.getToasts();
    expect(toasts).toHaveLength(1);
    expect(toasts[0]!.kind).toBe('error');
    expect(toasts[0]!.reason).toEqual({ code: 'download-failure' });
  });

  it('appStore: clear-builder-storage event calls scheduler.clearBuilder() — verify storage cleared (no pending save fires later)', () => {
    const puzzle = makeCompletePuzzle(13, 3);
    store.dispatch({ target: 'builder', kind: 'request-import-puzzle', fileContent: serializeComplete(puzzle) });

    store.getScheduler().scheduleBuilderSave(store.getBuilder());

    store.dispatch({ target: 'builder', kind: 'confirm-reset-builder' });

    expect(store.getBuilder().puzzle.gridSize).toBe(puzzle.gridSize);

    vi.advanceTimersByTime(1000);
    expect(inMemoryStorage.getBuilderBlob()).toBeNull();
  });

  it('appStore: clear-player-storage event calls scheduler.clearPlayer(key) — verify storage cleared for that key', () => {
    const puzzle = makeCompletePuzzle(17, 3);
    store.dispatch({ target: 'player', kind: 'import-puzzle', fileContent: serializeComplete(puzzle) });

    inMemoryStorage.savePlayerProgress(puzzle.key, JSON.stringify({
      version: 1,
      kind: 'player-progress',
      key: String(puzzle.key),
      gridSize: Number(puzzle.gridSize),
      playerLetters: [[null, null, null], [null, null, null], [null, null, null]],
    }));

    store.getScheduler().schedulePlayerSave(store.getPlayer());

    store.dispatch({ target: 'player', kind: 'confirm-reset-player' });

    vi.advanceTimersByTime(1000);
    expect(inMemoryStorage.getPlayerProgressMap().has(String(puzzle.key))).toBe(false);
  });

  it('appStore: load-player-progress event flow: storage has a serialized blob → dispatch apply-loaded-progress; check state.player reflects loaded letters', () => {
    const puzzle = makeCompletePuzzle(19, 3);
    const playerLetters = [
      [Letter.try('A'), Letter.try('B'), Letter.try('C')],
      [null, null, null],
      [Letter.try('X'), null, Letter.try('Z')],
    ];

    inMemoryStorage.savePlayerProgress(puzzle.key, JSON.stringify({
      version: 1,
      kind: 'player-progress',
      key: String(puzzle.key),
      gridSize: Number(puzzle.gridSize),
      playerLetters: playerLetters.map((row) => row.map((l) => (l === null ? null : String(l)))),
    }));

    store.dispatch({ target: 'player', kind: 'import-puzzle', fileContent: serializeComplete(puzzle) });

    const player = store.getPlayer();
    expect(player.phase).toBe('solving');
    if (player.phase !== 'solving') throw new Error('unreachable');

    const grid = player.puzzle.grid;
    expect(Grid.cellAt(grid, Row.of(0), Col.of(0)).playerLetter).toEqual(Letter.try('A'));
    expect(Grid.cellAt(grid, Row.of(0), Col.of(1)).playerLetter).toEqual(Letter.try('B'));
    expect(Grid.cellAt(grid, Row.of(0), Col.of(2)).playerLetter).toEqual(Letter.try('C'));
    expect(Grid.cellAt(grid, Row.of(2), Col.of(0)).playerLetter).toEqual(Letter.try('X'));
    expect(Grid.cellAt(grid, Row.of(2), Col.of(2)).playerLetter).toEqual(Letter.try('Z'));
  });

  it('appStore: load-player-progress with null blob → no apply-loaded-progress dispatched (state unchanged)', () => {
    const puzzle = makeCompletePuzzle(23, 3);
    store.dispatch({ target: 'player', kind: 'import-puzzle', fileContent: serializeComplete(puzzle) });

    const before = store.getPlayer();
    expect(before.phase).toBe('solving');
    if (before.phase !== 'solving') throw new Error('unreachable');
    expect(Grid.cellAt(before.puzzle.grid, Row.of(0), Col.of(0)).playerLetter).toBeNull();

    store.dispatch({ target: 'player', kind: 'import-new-puzzle' });
    store.dispatch({ target: 'player', kind: 'import-puzzle', fileContent: serializeComplete(puzzle) });

    const after = store.getPlayer();
    expect(after.phase).toBe('solving');
    if (after.phase !== 'solving') throw new Error('unreachable');
    expect(Grid.cellAt(after.puzzle.grid, Row.of(0), Col.of(0)).playerLetter).toBeNull();
  });

  it('appStore: load-player-progress with corrupt blob (parsePlayerProgress returns null) → no apply-loaded-progress dispatched, console.warn fires, state unchanged', () => {
    const puzzle = makeCompletePuzzle(29, 3);
    inMemoryStorage.savePlayerProgress(puzzle.key, 'not-valid-player-progress-json');

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    store.dispatch({ target: 'player', kind: 'import-puzzle', fileContent: serializeComplete(puzzle) });

    expect(warnSpy).toHaveBeenCalled();
    const player = store.getPlayer();
    expect(player.phase).toBe('solving');
    if (player.phase !== 'solving') throw new Error('unreachable');
    expect(Grid.cellAt(player.puzzle.grid, Row.of(0), Col.of(0)).playerLetter).toBeNull();

    warnSpy.mockRestore();
  });

  it('appStore: load-player-progress with storage failure → no apply-loaded-progress dispatched, no throw, state unchanged', () => {
    const puzzle = makeCompletePuzzle(31, 3);
    inMemoryStorage.simulateFailure = new Error('load failed');

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    expect(() => store.dispatch({ target: 'player', kind: 'import-puzzle', fileContent: serializeComplete(puzzle) })).not.toThrow();

    expect(warnSpy).not.toHaveBeenCalled();
    const player = store.getPlayer();
    expect(player.phase).toBe('solving');
    if (player.phase !== 'solving') throw new Error('unreachable');
    expect(Grid.cellAt(player.puzzle.grid, Row.of(0), Col.of(0)).playerLetter).toBeNull();

    warnSpy.mockRestore();
  });

  it('appStore: createAppStore uses the provided initial state; the internally-constructed scheduler persists via the injected storage port', () => {
    const initial = makeBlankAppState(42);
    const store = createAppStore(
      initial,
      { rng: seededRng, now: () => fakeClock.now() },
      ports,
    );

    expect(store.getBuilder()).toBe(initial.builder);
    expect(store.getPlayer()).toBe(initial.player);
    expect(store.getRoute()).toBe(initial.route);
    store.getScheduler().scheduleBuilderSave(store.getBuilder());
    vi.advanceTimersByTime(400);
    expect(inMemoryStorage.getBuilderBlob()).not.toBeNull();
  });

  it('appStore: failed builder write sets builderSaveFailed — getSaveHealth().builder true, no toast, one warn with the existing prefix', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    inMemoryStorage.nextWriteError = new Error('quota');

    store.getScheduler().scheduleBuilderSave(store.getBuilder());
    vi.advanceTimersByTime(400);

    expect(store.getSaveHealth().builder).toBe(true);
    expect(store.getToasts()).toHaveLength(0);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith('appStore: builder persistence write failed', expect.any(Error));
    warnSpy.mockRestore();
  });

  it('appStore: repeated failed builder writes keep the flag true and warn on every write', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    inMemoryStorage.nextWriteError = new Error('quota');
    store.getScheduler().scheduleBuilderSave(store.getBuilder());
    vi.advanceTimersByTime(400);
    expect(store.getSaveHealth().builder).toBe(true);

    inMemoryStorage.nextWriteError = new Error('quota again');
    store.getScheduler().scheduleBuilderSave(store.getBuilder());
    vi.advanceTimersByTime(400);

    expect(store.getSaveHealth().builder).toBe(true);
    expect(store.getToasts()).toHaveLength(0);
    expect(warnSpy).toHaveBeenCalledTimes(2);
    warnSpy.mockRestore();
  });

  it('appStore: a successful builder write clears the flag — the next failure re-sets it', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    inMemoryStorage.nextWriteError = new Error('quota');
    store.getScheduler().scheduleBuilderSave(store.getBuilder());
    vi.advanceTimersByTime(400);
    expect(store.getSaveHealth().builder).toBe(true);

    inMemoryStorage.nextWriteError = null;
    store.getScheduler().scheduleBuilderSave(store.getBuilder());
    vi.advanceTimersByTime(400);
    expect(store.getSaveHealth().builder).toBe(false);
    expect(store.getSaveHealth().player).toBe(false);

    inMemoryStorage.nextWriteError = new Error('quota again');
    store.getScheduler().scheduleBuilderSave(store.getBuilder());
    vi.advanceTimersByTime(400);
    expect(store.getSaveHealth().builder).toBe(true);

    warnSpy.mockRestore();
  });

  it('appStore: player and builder save-failure flags are independent — a player failure sets only the player flag, no toasts', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const puzzle = makeCompletePuzzle(7, 3);

    store.dispatch({ target: 'player', kind: 'import-puzzle', fileContent: serializeComplete(puzzle) });
    store.dispatch({ kind: 'navigate', route: 'play' });

    // Flush the import's enter-solving saves (progress + session) before the
    // one-shot write error is armed, so only the manual save below can hit it.
    vi.advanceTimersByTime(400);

    inMemoryStorage.nextWriteError = new Error('quota');
    store.getScheduler().schedulePlayerSave(store.getPlayer());
    vi.advanceTimersByTime(400);

    expect(store.getSaveHealth().player).toBe(true);
    expect(store.getSaveHealth().builder).toBe(false);
    expect(store.getToasts()).toHaveLength(0);
    expect(warnSpy).toHaveBeenCalledWith('appStore: player persistence write failed', expect.any(Error));

    inMemoryStorage.nextWriteError = new Error('builder quota');
    store.getScheduler().scheduleBuilderSave(store.getBuilder());
    vi.advanceTimersByTime(400);

    expect(store.getSaveHealth().builder).toBe(true);
    expect(store.getSaveHealth().player).toBe(true);
    expect(store.getToasts()).toHaveLength(0);

    warnSpy.mockRestore();
  });

  it('appStore: failed clearBuilder sets the flag (the dispatch joins the active work-queue); a second failed clear via confirm-reset-builder keeps it true', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const puzzle = makeCompletePuzzle(7, 3);
    store.dispatch({ target: 'builder', kind: 'request-import-puzzle', fileContent: serializeComplete(puzzle) });
    store.dispatch({ target: 'builder', kind: 'switch-to-fill' });
    store.dispatch({ target: 'builder', kind: 'select-cell', cell: Grid.tryCoord(puzzle.grid, 0, 0)! });
    store.dispatch({ target: 'builder', kind: 'type-letter', letter: Letter.try('A')! });

    inMemoryStorage.nextWriteError = new Error('clear fail');
    store.getScheduler().clearBuilder();

    expect(store.getSaveHealth().builder).toBe(true);
    expect(store.getToasts()).toHaveLength(0);
    expect(warnSpy).toHaveBeenCalledTimes(1);

    inMemoryStorage.nextWriteError = new Error('reset clear fail');
    const beforeKey = store.getBuilder().puzzle.key;
    store.dispatch({ target: 'builder', kind: 'request-reset-builder' });
    store.dispatch({ target: 'builder', kind: 'confirm-reset-builder' });

    expect(store.getBuilder().puzzle.key).not.toBe(beforeKey);
    expect(store.getSaveHealth().builder).toBe(true);

    warnSpy.mockRestore();
  });

  it('appStore: getBuilder() / getPlayer() return the live state slices (referential checks after no dispatch)', () => {
    const builder = store.getBuilder();
    const player = store.getPlayer();
    expect(store.getBuilder()).toBe(builder);
    expect(store.getPlayer()).toBe(player);
  });

  it('appStore: no save is scheduled before the first dispatch', () => {
    const initial = makeBlankAppState(42);
    const freshStore = createAppStore(
      initial,
      { rng: seededRng, now: () => fakeClock.now() },
      ports,
    );

    vi.advanceTimersByTime(1000);

    expect(freshStore.getBuilder()).toBe(initial.builder);
    expect(freshStore.getPlayer()).toBe(initial.player);
    expect(freshStore.getRoute()).toBe(initial.route);
    expect(inMemoryStorage.getBuilderBlob()).toBeNull();
    expect(inMemoryStorage.getPlayerProgressMap().size).toBe(0);
  });

  it('appStore: a builder change schedules a builder save', () => {
    store.dispatch({ target: 'builder', kind: 'switch-to-fill' });

    expect(inMemoryStorage.getBuilderBlob()).toBeNull();

    vi.advanceTimersByTime(400);

    expect(inMemoryStorage.getBuilderBlob()).not.toBeNull();
  });

  it('appStore: a player change schedules a player save', () => {
    const puzzle = makeCompletePuzzle(7, 3);
    store.dispatch({ target: 'player', kind: 'import-puzzle', fileContent: serializeComplete(puzzle) });

    expect(inMemoryStorage.getPlayerProgressMap().has(String(puzzle.key))).toBe(false);

    vi.advanceTimersByTime(400);

    const saved = inMemoryStorage.getPlayerProgressMap().get(String(puzzle.key));
    expect(saved).not.toBeUndefined();
  });

  it('appStore: an unrelated change schedules no save', () => {
    store.dispatch({ kind: 'navigate', route: 'play' });

    vi.advanceTimersByTime(1000);

    expect(inMemoryStorage.getBuilderBlob()).toBeNull();
    expect(inMemoryStorage.getPlayerProgressMap().size).toBe(0);
  });

  it('appStore: a builder reset clears storage and leaves no pending builder save', () => {
    store.dispatch({ target: 'builder', kind: 'switch-to-fill' });
    store.dispatch({ target: 'builder', kind: 'confirm-reset-builder' });

    expect(inMemoryStorage.getBuilderBlob()).toBeNull();

    vi.advanceTimersByTime(1000);

    expect(inMemoryStorage.getBuilderBlob()).toBeNull();
  });

  it('appStore: entering solving schedules a session save (advance 400ms → the slot holds a parseable player-session blob with the imported key)', () => {
    const puzzle = makeCompletePuzzle(37, 3);
    store.dispatch({ target: 'player', kind: 'import-puzzle', fileContent: serializeComplete(puzzle) });

    vi.advanceTimersByTime(400);

    const blob = inMemoryStorage.getPlayerSessionBlob();
    expect(blob).not.toBeNull();
    const restored = parsePlayerSession(blob!);
    expect(restored).not.toBeNull();
    expect(restored!.key).toBe(puzzle.key);
  });

  it('appStore: entering solving does not write the session synchronously (within 100ms)', () => {
    const puzzle = makeCompletePuzzle(41, 3);
    store.dispatch({ target: 'player', kind: 'import-puzzle', fileContent: serializeComplete(puzzle) });

    vi.advanceTimersByTime(100);

    expect(inMemoryStorage.getPlayerSessionBlob()).toBeNull();
  });

  it('appStore: leaving solving via import-new-puzzle clears the session slot synchronously', () => {
    const puzzle = makeCompletePuzzle(43, 3);
    store.dispatch({ target: 'player', kind: 'import-puzzle', fileContent: serializeComplete(puzzle) });
    vi.advanceTimersByTime(400);
    expect(inMemoryStorage.getPlayerSessionBlob()).not.toBeNull();

    store.dispatch({ target: 'player', kind: 'import-new-puzzle' });

    expect(inMemoryStorage.getPlayerSessionBlob()).toBeNull();
  });

  it('appStore: import-new-puzzle cancels a still-pending session save (advance timers → slot stays null)', () => {
    const puzzle = makeCompletePuzzle(47, 3);
    store.dispatch({ target: 'player', kind: 'import-puzzle', fileContent: serializeComplete(puzzle) });
    expect(inMemoryStorage.getPlayerSessionBlob()).toBeNull();

    store.dispatch({ target: 'player', kind: 'import-new-puzzle' });

    vi.advanceTimersByTime(1000);
    expect(inMemoryStorage.getPlayerSessionBlob()).toBeNull();
  });

  it('appStore: import-new-puzzle leaves the keyed progress blob intact (only the session slot is cleared)', () => {
    const puzzle = makeCompletePuzzle(53, 3);
    store.dispatch({ target: 'player', kind: 'import-puzzle', fileContent: serializeComplete(puzzle) });
    vi.advanceTimersByTime(400);
    expect(inMemoryStorage.getPlayerProgressMap().has(String(puzzle.key))).toBe(true);
    expect(inMemoryStorage.getPlayerSessionBlob()).not.toBeNull();

    store.dispatch({ target: 'player', kind: 'import-new-puzzle' });

    expect(inMemoryStorage.getPlayerSessionBlob()).toBeNull();
    expect(inMemoryStorage.getPlayerProgressMap().has(String(puzzle.key))).toBe(true);
  });

  it('appStore: confirm-reset-player stays solving — session slot kept, progress slot cleared by its event', () => {
    const puzzle = makeCompletePuzzle(59, 3);
    store.dispatch({ target: 'player', kind: 'import-puzzle', fileContent: serializeComplete(puzzle) });
    vi.advanceTimersByTime(400);
    expect(inMemoryStorage.getPlayerSessionBlob()).not.toBeNull();

    store.dispatch({ target: 'player', kind: 'confirm-reset-player' });

    expect(store.getPlayer().phase).toBe('solving');
    expect(inMemoryStorage.getPlayerSessionBlob()).not.toBeNull();
    expect(inMemoryStorage.getPlayerProgressMap().has(String(puzzle.key))).toBe(false);
  });

  it('appStore: a solving→solving change does not schedule a session save (type-letter then advance → no new session write)', () => {
    const puzzle = makeCompletePuzzle(61, 3);
    store.dispatch({ target: 'player', kind: 'import-puzzle', fileContent: serializeComplete(puzzle) });
    vi.advanceTimersByTime(400);
    expect(inMemoryStorage.getPlayerSessionBlob()).not.toBeNull();

    // Drain the slot straight through the port: a wrongly-scheduled session
    // save would re-populate it when the timers advance below.
    inMemoryStorage.clearPlayerSession();

    const player = store.getPlayer();
    expect(player.phase).toBe('solving');
    if (player.phase !== 'solving') throw new Error('unreachable');
    store.dispatch({ target: 'player', kind: 'select-cell', cell: Grid.tryCoord(player.puzzle.grid, 0, 0)! });
    store.dispatch({ target: 'player', kind: 'type-letter', letter: Letter.try('A')! });

    vi.advanceTimersByTime(1000);

    expect(inMemoryStorage.getPlayerSessionBlob()).toBeNull();
  });

  it('appStore: leaving solving flushes the pending progress save synchronously — letters typed inside the debounce window are on disk at the exit dispatch, and the session slot is cleared', () => {
    const puzzle = makeCompletePuzzle(79, 3);
    store.dispatch({ target: 'player', kind: 'import-puzzle', fileContent: serializeComplete(puzzle) });
    const player = store.getPlayer();
    expect(player.phase).toBe('solving');
    if (player.phase !== 'solving') throw new Error('unreachable');
    store.dispatch({ target: 'player', kind: 'select-cell', cell: Grid.tryCoord(player.puzzle.grid, 0, 0)! });
    store.dispatch({ target: 'player', kind: 'type-letter', letter: Letter.try('A')! });
    // No timer advance: the typed letter sits only in the pending snapshot.

    store.dispatch({ target: 'player', kind: 'import-new-puzzle' });

    const saved = inMemoryStorage.getPlayerProgressMap().get(String(puzzle.key));
    expect(saved).not.toBeUndefined();
    const parsed = parsePlayerProgress(saved!);
    expect(parsed).not.toBeNull();
    expect(parsed!.playerLetters[0]![0]).toEqual(Letter.try('A'));
    expect(inMemoryStorage.getPlayerSessionBlob()).toBeNull();
  });

  it('appStore: a non-solving player change schedules no player save (cannot clobber)', () => {
    const puzzle = makeCompletePuzzle(83, 3);
    store.dispatch({ target: 'player', kind: 'import-puzzle', fileContent: serializeComplete(puzzle) });
    const player = store.getPlayer();
    expect(player.phase).toBe('solving');
    if (player.phase !== 'solving') throw new Error('unreachable');
    store.dispatch({ target: 'player', kind: 'select-cell', cell: Grid.tryCoord(player.puzzle.grid, 0, 0)! });
    store.dispatch({ target: 'player', kind: 'type-letter', letter: Letter.try('A')! });
    store.dispatch({ target: 'player', kind: 'import-new-puzzle' });

    // The exit flush landed the typed letter synchronously.
    const flushed = inMemoryStorage.getPlayerProgressMap().get(String(puzzle.key));
    expect(flushed).not.toBeUndefined();

    // An import-phase report intent changes the player slice while non-solving.
    store.dispatch({ target: 'player', kind: 'report-import-read-failure' });

    vi.advanceTimersByTime(1000);

    const after = inMemoryStorage.getPlayerProgressMap().get(String(puzzle.key));
    expect(after).toBe(flushed);
  });

  it('appStore: a booted solving player re-attaches saved letters (initial player solving + progress blob in storage → letters applied by the construction-time dispatch)', () => {
    const puzzle = makeCompletePuzzle(67, 3);
    const player = PlayerState.loaded(puzzle);
    expect(player.phase).toBe('solving');
    if (player.phase !== 'solving') throw new Error('unreachable');
    const marked = Grid.updateCells(player.puzzle.grid, [
      {
        row: Row.of(0),
        col: Col.of(0),
        cell: Cell.setPlayerLetter(Grid.cellAt(player.puzzle.grid, Row.of(0), Col.of(0)), Letter.try('Q')!),
      },
      {
        row: Row.of(2),
        col: Col.of(2),
        cell: Cell.setPlayerLetter(Grid.cellAt(player.puzzle.grid, Row.of(2), Col.of(2)), Letter.try('Z')!),
      },
    ]);
    const solving = { ...player, puzzle: Puzzle.withGrid(player.puzzle, marked) };
    inMemoryStorage.savePlayerProgress(puzzle.key, serializePlayerProgress(solving));

    const booted = createAppStore(
      { ...makeBlankAppState(42), player },
      { rng: seededRng, now: () => fakeClock.now() },
      ports,
    );

    const bootedPlayer = booted.getPlayer();
    expect(bootedPlayer.phase).toBe('solving');
    if (bootedPlayer.phase !== 'solving') throw new Error('unreachable');
    expect(Grid.cellAt(bootedPlayer.puzzle.grid, Row.of(0), Col.of(0)).playerLetter).toEqual(Letter.try('Q'));
    expect(Grid.cellAt(bootedPlayer.puzzle.grid, Row.of(2), Col.of(2)).playerLetter).toEqual(Letter.try('Z'));
  });

  it('appStore: a booted solving player with no progress blob stays pristine (no throw, grid unchanged)', () => {
    const puzzle = makeCompletePuzzle(71, 3);
    const player = PlayerState.loaded(puzzle);
    const makeBooted = () => createAppStore(
      { ...makeBlankAppState(42), player },
      { rng: seededRng, now: () => fakeClock.now() },
      ports,
    );

    expect(() => makeBooted()).not.toThrow();

    const bootedPlayer = makeBooted().getPlayer();
    expect(bootedPlayer.phase).toBe('solving');
    if (bootedPlayer.phase !== 'solving') throw new Error('unreachable');
    expect(Grid.cellAt(bootedPlayer.puzzle.grid, Row.of(0), Col.of(0)).playerLetter).toBeNull();
  });

  it('appStore: a booted solving player with a corrupt progress blob stays pristine (console.warn fires, no throw)', () => {
    const puzzle = makeCompletePuzzle(73, 3);
    const player = PlayerState.loaded(puzzle);
    inMemoryStorage.savePlayerProgress(puzzle.key, 'not-valid-player-progress-json');

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const makeBooted = () => createAppStore(
      { ...makeBlankAppState(42), player },
      { rng: seededRng, now: () => fakeClock.now() },
      ports,
    );

    expect(() => makeBooted()).not.toThrow();

    const bootedPlayer = makeBooted().getPlayer();
    expect(warnSpy).toHaveBeenCalled();
    expect(bootedPlayer.phase).toBe('solving');
    if (bootedPlayer.phase !== 'solving') throw new Error('unreachable');
    expect(Grid.cellAt(bootedPlayer.puzzle.grid, Row.of(0), Col.of(0)).playerLetter).toBeNull();

    warnSpy.mockRestore();
  });

  it('appStore: set-theme writes the settings blob synchronously', () => {
    store.dispatch({ kind: 'set-theme', theme: 'dark' });

    // No timer advance: the settings write is synchronous at the dispatch
    // comparison site, never through the debounced scheduler (§8).
    const blob = store.getPorts().storage.loadAppSettings();
    expect(blob).toEqual({ kind: 'loaded', value: serializeAppSettings({ theme: 'dark' }) });
  });

  it('appStore: set-theme with the same value writes nothing', () => {
    expect(store.getSettings().theme).toBe('system');

    store.dispatch({ kind: 'set-theme', theme: 'system' });

    expect(store.getPorts().storage.loadAppSettings()).toEqual({ kind: 'absent' });
  });

  it('appStore: onSettingsChange fires on a settings change and not on unrelated dispatches', () => {
    const onSettingsChange = vi.fn();
    const freshStore = createAppStore(
      makeBlankAppState(42),
      { rng: seededRng, now: () => fakeClock.now() },
      ports,
      { onSettingsChange },
    );

    freshStore.dispatch({ kind: 'set-theme', theme: 'dark' });
    expect(onSettingsChange).toHaveBeenCalledTimes(1);
    expect(onSettingsChange).toHaveBeenCalledWith({ theme: 'dark' });

    freshStore.dispatch({ kind: 'navigate', route: 'play' });
    expect(onSettingsChange).toHaveBeenCalledTimes(1);
  });

  it('appStore: a failed settings write warns and still fires onSettingsChange', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const onSettingsChange = vi.fn();
    const freshStore = createAppStore(
      makeBlankAppState(42),
      { rng: seededRng, now: () => fakeClock.now() },
      ports,
      { onSettingsChange },
    );
    inMemoryStorage.nextWriteError = new Error('settings quota');

    freshStore.dispatch({ kind: 'set-theme', theme: 'dark' });

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith('appStore: app-settings persistence write failed', expect.any(Error));
    expect(onSettingsChange).toHaveBeenCalledTimes(1);
    expect(onSettingsChange).toHaveBeenCalledWith({ theme: 'dark' });
    // Warn-only failure: no save-failure flag for the settings slice (§8).
    expect(freshStore.getSaveHealth()).toEqual({ builder: false, player: false });

    warnSpy.mockRestore();
  });

  it('appStore: getSettings and getSettingsOpen expose the slices', () => {
    expect(store.getSettingsOpen()).toBe(false);

    store.dispatch({ kind: 'open-settings' });
    expect(store.getSettingsOpen()).toBe(true);

    store.dispatch({ kind: 'set-theme', theme: 'dark' });
    expect(store.getSettings()).toEqual({ theme: 'dark' });

    store.dispatch({ kind: 'close-settings' });
    expect(store.getSettingsOpen()).toBe(false);
    expect(store.getSettings()).toEqual({ theme: 'dark' });
  });
});
