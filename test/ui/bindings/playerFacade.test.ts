import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AppState } from '../../../src/app/state/state';
import type { AppState as AppStateType } from '../../../src/app/state/state';
import { DEFAULT_SETTINGS } from '../../../src/app/state/settings';
import { BuilderState } from '../../../src/builder/state/state';
import { PlayerState } from '../../../src/player/state/state';
import { createAppStore, type AppPorts, type AppStore } from '../../../src/ui/bindings/appStore.svelte';
import { createPlayerFacade, type PlayerFacade } from '../../../src/ui/bindings/playerFacade';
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
import { Title } from '../../../src/domain/puzzle/Title';
import { Author } from '../../../src/domain/puzzle/Author';
import { WordDerivation } from '../../../src/domain/word/WordDerivation';
import { Numbering } from '../../../src/domain/word/Numbering';
import { serializeComplete } from '../../../src/domain/format/v1Json';

function makeRng(seed: number): SeededRng {
  return new SeededRng(seed);
}

function makeCompletePuzzle(seed: number, size: number): Puzzle {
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
  puzzle = Puzzle.withMetadata(puzzle, Title.of('Test Title'), Author.of('Test Author'));
  return puzzle;
}

function makeBlankAppState(seed: number): AppStateType {
  const rng = makeRng(seed);
  const key = PuzzleKey.generate(rng);
  return AppState.blank(GridSize.of(15), key);
}

describe('playerFacade.ts', () => {
  let inMemoryStorage: InMemoryStoragePort;
  let stubDownload: StubDownloadPort;
  let seededRng: SeededRng;
  let fakeClock: FakeClock;
  let store: AppStore;
  let playerFacade: PlayerFacade;

  function makePorts(): AppPorts {
    return { storage: inMemoryStorage, download: stubDownload, filePick: { pickFile: async () => ({ kind: 'picked', text: '' }), readDroppedFile: async () => ({ kind: 'read', text: '' }) }, urlLoad: { load: async () => ({ kind: 'failed', error: new Error('url load stub') }) } };
  }

  beforeEach(() => {
    inMemoryStorage = new InMemoryStoragePort();
    stubDownload = new StubDownloadPort();
    seededRng = makeRng(42);
    fakeClock = new FakeClock(0);

    const initial = makeBlankAppState(42);
    store = createAppStore(
      initial,
      { rng: seededRng, now: () => fakeClock.now() },
      makePorts(),
    );
    playerFacade = createPlayerFacade(store);
  });

  it('playerFacade: playerShellVM() returns a PlayerShellVM with phase="import" by default', () => {
    const vm = playerFacade.playerShellVM();

    expect(vm.phase).toBe('import');
  });

  it('playerFacade: playerShellVM() import phase carries only the import error', () => {
    const vm = playerFacade.playerShellVM();

    expect(Object.keys(vm)).toEqual(['phase', 'importError']);
    expect(vm.phase).toBe('import');
    if (vm.phase !== 'import') throw new Error('unreachable');
    expect(vm.importError).toBeNull();
  });

  it('playerFacade: getPlayerState is not exposed on the facade', () => {
    expect('getPlayerState' in playerFacade).toBe(false);
  });

  it('playerFacade: playerShellVM() solving phase (after fresh createAppStore): phase="solving", title/author populated from puzzle', () => {
    const puzzle = makeCompletePuzzle(1, 3);
    const rng = makeRng(1);
    const key = PuzzleKey.generate(rng);
    const state: AppStateType = {
      route: 'landing',
      builder: BuilderState.blank(GridSize.of(15), key),
      player: PlayerState.loaded(puzzle),
      toasts: [],
      modal: null,
      pendingConfirmIntent: null,
      builderSaveFailed: false,
      playerSaveFailed: false,
      settings: DEFAULT_SETTINGS,
      settingsOpen: false,
    };
    const freshStore = createAppStore(
      state,
      { rng, now: () => fakeClock.now() },
      makePorts(),
    );
    const freshPlayerFacade = createPlayerFacade(freshStore);

    const vm = freshPlayerFacade.playerShellVM();

    expect(vm.phase).toBe('solving');
    if (vm.phase !== 'solving') throw new Error('unreachable');
    expect(vm.title).toBe('Test Title');
    expect(vm.author).toBe('Test Author');
  });

  it('playerFacade: dispatchPlayer import-puzzle (with a valid complete JSON file) transitions state.player to phase=solving', () => {
    const puzzle = makeCompletePuzzle(2, 3);
    const fileContent = serializeComplete(puzzle);

    playerFacade.dispatch({ kind: 'import-puzzle', target: 'player', fileContent });

    const vm = playerFacade.playerShellVM();

    expect(vm.phase).toBe('solving');
    if (vm.phase !== 'solving') throw new Error('unreachable');
    expect(vm.toolbar.canCheck).toBe(true);
  });

  it('playerFacade: dispatchPlayer select-cell intent (during solving) sets state.player.cursor', () => {
    const puzzle = makeCompletePuzzle(3, 3);
    const fileContent = serializeComplete(puzzle);
    playerFacade.dispatch({ kind: 'import-puzzle', target: 'player', fileContent });
    store.dispatch({ kind: 'navigate', route: 'play' });

    const playerBefore = store.getPlayer();
    if (playerBefore.phase !== 'solving') throw new Error('expected solving');
    playerFacade.dispatch({ kind: 'select-cell', target: 'player', cell: Grid.tryCoord(playerBefore.puzzle.grid, 0, 0)! });

    const player = store.getPlayer();
    expect(player.phase).toBe('solving');
    if (player.phase !== 'solving') throw new Error('unreachable');
    expect(player.cursor).not.toBeNull();
    expect(player.cursor!.row).toBe(Row.of(0));
    expect(player.cursor!.col).toBe(Col.of(0));
  });

  it('playerFacade: dispatchPlayer then playerShellVM() reflects new state', () => {
    const puzzle = makeCompletePuzzle(4, 3);
    const fileContent = serializeComplete(puzzle);
    playerFacade.dispatch({ kind: 'import-puzzle', target: 'player', fileContent });
    store.dispatch({ kind: 'navigate', route: 'play' });
    const player = store.getPlayer();
    if (player.phase !== 'solving') throw new Error('expected solving');
    playerFacade.dispatch({ kind: 'select-cell', target: 'player', cell: Grid.tryCoord(player.puzzle.grid, 1, 1)! });

    const vm = playerFacade.playerShellVM();

    expect(vm.phase).toBe('solving');
    if (vm.phase !== 'solving') throw new Error('unreachable');
    // select-cell mints typing focus (Focus section); pin the VM passthrough of the counter.
    expect(vm.grid.typingFocusSeq).toBe(1);
  });

  describe('primitive dispatch helpers', () => {
    function enterSolvingPhase(): void {
      const puzzle = makeCompletePuzzle(10, 3);
      const fileContent = serializeComplete(puzzle);
      playerFacade.actions.importScreen.importPuzzle(fileContent);
      store.dispatch({ kind: 'navigate', route: 'play' });
    }

    it('playerFacade: dispatchSelectCell(0,0) sets player.cursor', () => {
      enterSolvingPhase();
      playerFacade.actions.grid.selectCell(0, 0);

      const player = store.getPlayer();
      expect(player.phase).toBe('solving');
      if (player.phase !== 'solving') throw new Error('unreachable');
      expect(player.cursor).not.toBeNull();
      expect(player.cursor!.row).toBe(Row.of(0));
      expect(player.cursor!.col).toBe(Col.of(0));
    });

    it('playerFacade: dispatchTypeLetter("A") sets player cell letter', () => {
      enterSolvingPhase();
      playerFacade.actions.grid.selectCell(0, 0);
      playerFacade.actions.grid.typeLetter('A');

      const player = store.getPlayer();
      expect(player.phase).toBe('solving');
      if (player.phase !== 'solving') throw new Error('unreachable');
      expect(player.puzzle.grid[0]![0]!.playerLetter).toEqual(Letter.try('A'));
    });

    it('playerFacade: dispatchTypeLetter silently drops "!"', () => {
      enterSolvingPhase();
      playerFacade.actions.grid.selectCell(0, 0);
      playerFacade.actions.grid.typeLetter('!');

      const player = store.getPlayer();
      expect(player.phase).toBe('solving');
      if (player.phase !== 'solving') throw new Error('unreachable');
      expect(player.puzzle.grid[0]![0]!.playerLetter).toBeNull();
    });

    it('playerFacade: dispatchBackspace clears the selected cell', () => {
      enterSolvingPhase();
      playerFacade.actions.grid.selectCell(0, 0);
      playerFacade.actions.grid.typeLetter('A');
      playerFacade.actions.grid.backspace();

      const player = store.getPlayer();
      expect(player.phase).toBe('solving');
      if (player.phase !== 'solving') throw new Error('unreachable');
      expect(player.puzzle.grid[0]![0]!.playerLetter).toBeNull();
    });

    it('playerFacade: dispatchImportPuzzle on valid JSON transitions state.player to solving (no import errors retained)', () => {
      const puzzle = makeCompletePuzzle(11, 3);
      const fileContent = serializeComplete(puzzle);
      playerFacade.actions.importScreen.importPuzzle(fileContent);

      const player = store.getPlayer();
      expect(player.phase).toBe('solving');
      if (player.phase !== 'solving') throw new Error('unreachable');
      const vm = playerFacade.playerShellVM();
      expect(vm.phase).toBe('solving');
    });

    it('playerFacade: dispatchCheck sets checkResult with no emptyCells and no incorrectCells when grid empty/unanswered', () => {
      enterSolvingPhase();
      playerFacade.actions.toolbar.check();

      const player = store.getPlayer();
      expect(player.phase).toBe('solving');
      if (player.phase !== 'solving') throw new Error('unreachable');
      expect(player.checkResult).not.toBeNull();
      expect(player.checkResult!.incorrectCells).toEqual([]);
      expect(player.checkResult!.classification).toBe('incomplete-correct');
    });

    it('playerFacade: dispatchOpenAnagramHelper opens anagram modal', () => {
      enterSolvingPhase();
      playerFacade.actions.grid.selectCell(0, 0);
      playerFacade.actions.toolbar.openAnagramHelper();

      const vm = playerFacade.playerShellVM();
      expect(vm.phase).toBe('solving');
      if (vm.phase !== 'solving') throw new Error('unreachable');
      expect(vm.anagram).not.toBeNull();
    });

    it('playerFacade: dispatchCloseAnagramHelper closes anagram modal', () => {
      enterSolvingPhase();
      playerFacade.actions.grid.selectCell(0, 0);
      playerFacade.actions.toolbar.openAnagramHelper();
      playerFacade.actions.anagram.close();

      const vm = playerFacade.playerShellVM();
      expect(vm.phase).toBe('solving');
      if (vm.phase !== 'solving') throw new Error('unreachable');
      expect(vm.anagram).toBeNull();
    });

    it('playerFacade: dispatchAnagramInput updates anagram modal input', () => {
      enterSolvingPhase();
      playerFacade.actions.grid.selectCell(0, 0);
      playerFacade.actions.toolbar.openAnagramHelper();
      playerFacade.actions.anagram.input('CBA');

      const vm = playerFacade.playerShellVM();
      expect(vm.phase).toBe('solving');
      if (vm.phase !== 'solving') throw new Error('unreachable');
      expect(vm.anagram).not.toBeNull();
      expect(vm.anagram!.input).toBe('CBA');
    });

    it('playerFacade: dispatchAnagramScramble populates scrambledArrangement', () => {
      enterSolvingPhase();
      playerFacade.actions.grid.selectCell(0, 0);
      playerFacade.actions.toolbar.openAnagramHelper();
      playerFacade.actions.anagram.input('CBA');
      playerFacade.actions.anagram.scramble();

      const player = store.getPlayer();
      expect(player.phase).toBe('solving');
      if (player.phase !== 'solving') throw new Error('unreachable');
      expect(player.anagram).not.toBeNull();
      expect(player.anagram!.scrambledArrangement).not.toBeNull();
      expect(player.anagram!.scrambledArrangement!.length).toBeGreaterThan(0);
    });

    it('playerFacade: dispatchMoveCursor("down") does not throw', () => {
      enterSolvingPhase();
      expect(() => playerFacade.actions.grid.moveCursor('down', 1)).not.toThrow();
    });

    it('playerFacade: dispatchBrowseCluePanelWord moves the cursor without bumping typingFocusSeq', () => {
      enterSolvingPhase();
      const before = store.getPlayer();
      if (before.phase !== 'solving') throw new Error('expected solving');
      const wordKey = before.puzzle.words[0]!.key;

      playerFacade.actions.cluePanel.browseCluePanelWord(wordKey);

      const player = store.getPlayer();
      expect(player.phase).toBe('solving');
      if (player.phase !== 'solving') throw new Error('unreachable');
      expect(player.cursor).toEqual({
        row: wordKey.startRow,
        col: wordKey.startCol,
        direction: wordKey.direction,
      });
      expect(player.typingFocusSeq).toBe(0);
    });
  });

  it('playerFacade: pickFile returns text and dispatches nothing when port returns picked', async () => {
    const filePick = { pickFile: vi.fn(async () => ({ kind: 'picked' as const, text: 'known-file-content' })), readDroppedFile: vi.fn(async () => ({ kind: 'read' as const, text: '' })) };
    const ports: AppPorts = { storage: inMemoryStorage, download: stubDownload, filePick, urlLoad: { load: async () => ({ kind: 'failed', error: new Error('url load stub') }) } };
    const storeWithPick = createAppStore(
      makeBlankAppState(42),
      { rng: seededRng, now: () => fakeClock.now() },
      ports,
    );
    storeWithPick.dispatch({ kind: 'navigate', route: 'play' });
    const playerWithPick = createPlayerFacade(storeWithPick);
    const dispatchSpy = vi.spyOn(storeWithPick, 'dispatch');

    const result = await playerWithPick.pickFile();

    expect(filePick.pickFile).toHaveBeenCalledTimes(1);
    expect(result).toBe('known-file-content');
    expect(dispatchSpy).not.toHaveBeenCalled();
  });

  it('playerFacade: pickFile returns null and dispatches nothing when port returns cancelled', async () => {
    const filePick = { pickFile: async () => ({ kind: 'cancelled' as const }), readDroppedFile: async () => ({ kind: 'read' as const, text: '' }) };
    const ports: AppPorts = { storage: inMemoryStorage, download: stubDownload, filePick, urlLoad: { load: async () => ({ kind: 'failed', error: new Error('url load stub') }) } };
    const storeWithPick = createAppStore(
      makeBlankAppState(42),
      { rng: seededRng, now: () => fakeClock.now() },
      ports,
    );
    storeWithPick.dispatch({ kind: 'navigate', route: 'play' });
    const playerWithPick = createPlayerFacade(storeWithPick);
    const dispatchSpy = vi.spyOn(storeWithPick, 'dispatch');

    const result = await playerWithPick.pickFile();

    expect(result).toBeNull();
    expect(dispatchSpy).not.toHaveBeenCalled();
  });

  it('playerFacade: pickFile returns null, warns once, dispatches report-pick-failure, and surfaces error toast when port returns failed', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const filePick = { pickFile: async () => ({ kind: 'failed' as const, error: new Error('pick failed') }), readDroppedFile: async () => ({ kind: 'read' as const, text: '' }) };
    const ports: AppPorts = { storage: inMemoryStorage, download: stubDownload, filePick, urlLoad: { load: async () => ({ kind: 'failed', error: new Error('url load stub') }) } };
    const storeWithPick = createAppStore(
      makeBlankAppState(42),
      { rng: seededRng, now: () => fakeClock.now() },
      ports,
    );
    storeWithPick.dispatch({ kind: 'navigate', route: 'play' });
    const playerWithPick = createPlayerFacade(storeWithPick);
    const dispatchSpy = vi.spyOn(storeWithPick, 'dispatch');

    const result = await playerWithPick.pickFile();

    expect(result).toBeNull();
    expect(dispatchSpy).toHaveBeenCalledTimes(1);
    expect(dispatchSpy).toHaveBeenCalledWith({ kind: 'report-pick-failure', target: 'player' });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith('playerFacade: pickFile failed:', new Error('pick failed'));
    expect(storeWithPick.getToasts()).toHaveLength(1);
    expect(storeWithPick.getToasts()[0]).toMatchObject({ kind: 'error', reason: { code: 'import-pick-failure' } });
    expect(storeWithPick.getPlayer()).toEqual({ phase: 'import', lastImportReject: { code: 'import-pick-failure' } });
    warnSpy.mockRestore();
  });

  it('playerFacade: importDroppedFile dispatches import-puzzle with the port-read text when readDroppedFile succeeds', async () => {
    const file = new File([], 'puzzle.json');
    const filePick = { pickFile: async () => ({ kind: 'picked' as const, text: '' }), readDroppedFile: async () => ({ kind: 'read' as const, text: 'dropped text' }) };
    const ports: AppPorts = { storage: inMemoryStorage, download: stubDownload, filePick, urlLoad: { load: async () => ({ kind: 'failed', error: new Error('url load stub') }) } };
    const storeWithDrop = createAppStore(
      makeBlankAppState(42),
      { rng: seededRng, now: () => fakeClock.now() },
      ports,
    );
    const playerWithDrop = createPlayerFacade(storeWithDrop);
    storeWithDrop.dispatch({ kind: 'navigate', route: 'play' });
    const dispatchSpy = vi.spyOn(storeWithDrop, 'dispatch');

    await playerWithDrop.actions.importScreen.importDroppedFile(file);

    expect(dispatchSpy).toHaveBeenCalledTimes(1);
    expect(dispatchSpy).toHaveBeenCalledWith({ kind: 'import-puzzle', target: 'player', fileContent: 'dropped text' });
  });

  it('playerFacade: importDroppedFile dispatches report-import-read-failure, warns once, and leaves state otherwise unchanged when readDroppedFile returns failed', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const file = new File([], 'puzzle.json');
    const filePick = { pickFile: async () => ({ kind: 'picked' as const, text: '' }), readDroppedFile: async () => ({ kind: 'failed' as const, error: new Error('read error') }) };
    const ports: AppPorts = { storage: inMemoryStorage, download: stubDownload, filePick, urlLoad: { load: async () => ({ kind: 'failed', error: new Error('url load stub') }) } };
    const storeWithDrop = createAppStore(
      makeBlankAppState(42),
      { rng: seededRng, now: () => fakeClock.now() },
      ports,
    );
    const playerWithDrop = createPlayerFacade(storeWithDrop);
    storeWithDrop.dispatch({ kind: 'navigate', route: 'play' });
    const dispatchSpy = vi.spyOn(storeWithDrop, 'dispatch');

    await playerWithDrop.actions.importScreen.importDroppedFile(file);

    expect(dispatchSpy).toHaveBeenCalledTimes(1);
    expect(dispatchSpy).toHaveBeenCalledWith({ kind: 'report-import-read-failure', target: 'player' });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith('playerFacade: failed to read dropped file:', new Error('read error'));
    expect(storeWithDrop.getToasts()).toHaveLength(1);
    expect(storeWithDrop.getToasts()[0]).toMatchObject({ kind: 'error', reason: { code: 'import-read-failure' } });
    expect(storeWithDrop.getPlayer()).toEqual({ phase: 'import', lastImportReject: { code: 'import-read-failure' } });
    warnSpy.mockRestore();
  });

  it('playerFacade: importFromUrl dispatches import-puzzle with the fetched text when the port loads', async () => {
    const urlLoad = { load: vi.fn(async () => ({ kind: 'loaded' as const, text: 'fetched text' })) };
    const ports: AppPorts = { storage: inMemoryStorage, download: stubDownload, filePick: { pickFile: async () => ({ kind: 'picked', text: '' }), readDroppedFile: async () => ({ kind: 'read', text: '' }) }, urlLoad };
    const storeWithUrl = createAppStore(
      makeBlankAppState(42),
      { rng: seededRng, now: () => fakeClock.now() },
      ports,
    );
    storeWithUrl.dispatch({ kind: 'navigate', route: 'play' });
    const playerWithUrl = createPlayerFacade(storeWithUrl);
    const dispatchSpy = vi.spyOn(storeWithUrl, 'dispatch');

    await playerWithUrl.actions.importScreen.importFromUrl('https://example.com/puzzle.json');

    expect(urlLoad.load).toHaveBeenCalledWith('https://example.com/puzzle.json');
    expect(dispatchSpy).toHaveBeenCalledTimes(1);
    expect(dispatchSpy).toHaveBeenCalledWith({ kind: 'import-puzzle', target: 'player', fileContent: 'fetched text' });
  });

  it('playerFacade: importFromUrl dispatches report-url-load-failure and not import-puzzle when the port fails', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const urlLoad = { load: vi.fn(async () => ({ kind: 'failed' as const, error: new Error('load error') })) };
    const ports: AppPorts = { storage: inMemoryStorage, download: stubDownload, filePick: { pickFile: async () => ({ kind: 'picked', text: '' }), readDroppedFile: async () => ({ kind: 'read', text: '' }) }, urlLoad };
    const storeWithUrl = createAppStore(
      makeBlankAppState(42),
      { rng: seededRng, now: () => fakeClock.now() },
      ports,
    );
    storeWithUrl.dispatch({ kind: 'navigate', route: 'play' });
    const playerWithUrl = createPlayerFacade(storeWithUrl);
    const dispatchSpy = vi.spyOn(storeWithUrl, 'dispatch');

    await playerWithUrl.actions.importScreen.importFromUrl('https://example.com/puzzle.json');

    expect(dispatchSpy).toHaveBeenCalledTimes(1);
    expect(dispatchSpy).toHaveBeenCalledWith({ kind: 'report-url-load-failure', target: 'player' });
    expect(dispatchSpy).not.toHaveBeenCalledWith(expect.objectContaining({ kind: 'import-puzzle' }));
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith('playerFacade: failed to load URL:', new Error('load error'));
    expect(storeWithUrl.getToasts()).toHaveLength(1);
    expect(storeWithUrl.getToasts()[0]).toMatchObject({ kind: 'error', reason: { code: 'import-url-load-failure' } });
    expect(storeWithUrl.getPlayer()).toEqual({ phase: 'import', lastImportReject: { code: 'import-url-load-failure' } });
    warnSpy.mockRestore();
  });

  it('playerFacade: bundledChoices() lists the bundled puzzles', () => {
    const choices = playerFacade.bundledChoices();

    expect(choices.length).toBeGreaterThan(0);
    const ids = choices.map((c) => c.id);
    expect([...ids].sort()).toEqual(ids);
    for (const choice of choices) {
      expect(choice.id.endsWith('.json')).toBe(true);
    }
  });

  it('playerFacade: loadBundledPuzzle dispatches import-puzzle with the bundled content', () => {
    const choices = playerFacade.bundledChoices();
    const first = choices[0];
    if (first === undefined) throw new Error('expected at least one bundled choice');

    playerFacade.actions.importScreen.loadBundledPuzzle(first.id);

    const player = store.getPlayer();
    expect(player.phase).toBe('solving');
    const vm = playerFacade.playerShellVM();
    if (vm.phase !== 'solving') throw new Error('unreachable');
    expect(vm.title).toBe(first.title);
  });

  it('playerFacade: loadBundledPuzzle with an unknown id is a no-op', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const before = store.getPlayer();

    playerFacade.actions.importScreen.loadBundledPuzzle('no-such-puzzle.json');

    expect(store.getPlayer().phase).toBe('import');
    expect(store.getPlayer()).toEqual(before);
    warnSpy.mockRestore();
  });

  it('playerFacade: saveBannerVM() returns null while the player save health flag is unset', () => {
    expect(playerFacade.saveBannerVM()).toBeNull();
  });

  it('playerFacade: saveBannerVM() returns the player message after report-player-save-result { ok: false }', () => {
    store.dispatch({ kind: 'report-player-save-result', ok: false });

    const vm = playerFacade.saveBannerVM();
    expect(vm).not.toBeNull();
    expect(vm!.message).toBe('Saving failed — your solving progress is not being kept.');
  });

  it('playerFacade: two createPlayerFacade instances over two appStores are independent', () => {
    const storeA = createAppStore(
      makeBlankAppState(1),
      { rng: makeRng(1), now: () => fakeClock.now() },
      makePorts(),
    );
    const a = createPlayerFacade(storeA);
    const storeB = createAppStore(
      makeBlankAppState(2),
      { rng: makeRng(2), now: () => fakeClock.now() },
      makePorts(),
    );
    const b = createPlayerFacade(storeB);

    const puzzle = makeCompletePuzzle(99, 3);
    a.actions.importScreen.importPuzzle(serializeComplete(puzzle));

    expect(b.playerShellVM().phase).toBe('import');
  });
});
