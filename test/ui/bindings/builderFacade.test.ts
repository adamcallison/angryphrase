import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AppState } from '../../../src/app/state/state';
import type { AppState as AppStateType } from '../../../src/app/state/state';
import { createAppStore, type AppPorts, type AppStore } from '../../../src/ui/bindings/appStore.svelte';
import { InMemoryStoragePort } from '../../fakes/InMemoryStoragePort';
import { StubDownloadPort } from '../../fakes/StubDownloadPort';
import { SeededRng } from '../../fakes/SeededRng';
import { FakeClock } from '../../fakes/FakeClock';
import { GridSize } from '../../../src/domain/grid/GridSize';
import { PuzzleKey } from '../../../src/domain/puzzle/PuzzleKey';
import { Row } from '../../../src/domain/grid/Row';
import { Col } from '../../../src/domain/grid/Col';
import { Letter } from '../../../src/domain/letter/Letter';
import { Puzzle } from '../../../src/domain/puzzle/Puzzle';
import { Cell } from '../../../src/domain/grid/Cell';
import { Grid } from '../../../src/domain/grid/Grid';
import type { SymmetryKind } from '../../../src/domain/grid/Symmetry';
import { WordDerivation } from '../../../src/domain/word/WordDerivation';
import { Numbering } from '../../../src/domain/word/Numbering';
import { Title } from '../../../src/domain/puzzle/Title';
import { Author } from '../../../src/domain/puzzle/Author';
import { serializeComplete } from '../../../src/domain/format/v1Json';
import { createBuilderFacade, type BuilderFacade } from '../../../src/ui/bindings/builderFacade';
import { whiteGrid } from '../../helpers/whiteGrid';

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

function makeRng(seed: number): SeededRng {
  return new SeededRng(seed);
}

function makeBlankAppState(seed: number): AppStateType {
  const rng = makeRng(seed);
  const key = PuzzleKey.generate(rng);
  // Explicit white canvas: the fresh builder state mints an all-black grid,
  // but these facade tests exercise cell interaction on a white canvas.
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

describe('builderFacade.ts', () => {
  let inMemoryStorage: InMemoryStoragePort;
  let stubDownload: StubDownloadPort;
  let seededRng: SeededRng;
  let fakeClock: FakeClock;
  let store: AppStore;
  let builderFacade: BuilderFacade;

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
    builderFacade = createBuilderFacade(store);
    store.dispatch({ kind: 'navigate', route: 'build' });
  });

  it('builderFacade: builderShellVM() returns a BuilderShellVM (with toolbar, grid, cluePanel, displacedClues, subModeBanner, title, author all populated)', () => {
    const vm = builderFacade.builderShellVM();

    expect(vm).toBeDefined();
    expect(vm.toolbar).toBeDefined();
    expect(vm.grid).toBeDefined();
    expect(vm.grid.size).toBe(15);
    expect(vm.grid.cells).toHaveLength(15);
    expect(vm.cluePanel).toBeDefined();
    expect(vm.cluePanel.across).toBeDefined();
    expect(vm.cluePanel.down).toBeDefined();
    expect(vm.displacedClues).toBeDefined();
    expect(vm.displacedClues.entries).toEqual([]);
    expect(vm.subModeBanner).toBeDefined();
    expect(vm.subModeBanner.kind).toBe('none');
    expect(typeof vm.title).toBe('string');
    expect(typeof vm.author).toBe('string');
  });

  it('builderFacade: builderShellVM() reflects state.builder.mode === "design" initially', () => {
    expect(builderFacade.builderShellVM().toolbar.mode).toBe('design');
  });

  it('builderFacade: getBuilderState is not exposed on the facade', () => {
    expect('getBuilderState' in builderFacade).toBe(false);
  });

  it('builderFacade: dispatchBuilder change-grid-size intent mutates state.builder.puzzle.gridSize', () => {
    builderFacade.dispatch({ target: 'builder', kind: 'change-grid-size', size: GridSize.of(12) });

    expect(store.getBuilder().puzzle.gridSize).toBe(GridSize.of(12));
    expect(builderFacade.builderShellVM().toolbar.gridSizeInput).toBe(12);
  });

  it('builderFacade: clickCell ignores an out-of-range row without dispatching', () => {
    const dispatchSpy = vi.spyOn(store, 'dispatch');
    const before = store.getBuilder();

    expect(() => builderFacade.actions.grid.clickCell(-1, 0)).not.toThrow();
    expect(dispatchSpy).not.toHaveBeenCalled();
    expect(store.getBuilder()).toBe(before);
    dispatchSpy.mockRestore();
  });

  it('builderFacade: dispatchBuilder select-cell intent mutates state.builder.cursor', () => {
    builderFacade.dispatch({ target: 'builder', kind: 'switch-to-fill' });
    const builder = store.getBuilder();
    builderFacade.dispatch({ target: 'builder', kind: 'select-cell', cell: Grid.tryCoord(builder.puzzle.grid, 0, 0)! });

    expect(store.getBuilder().cursor).not.toBeNull();
  });

  it('builderFacade: dispatchBuilder then builderShellVM() reflects the new state ladder', () => {
    builderFacade.dispatch({ target: 'builder', kind: 'change-grid-size', size: GridSize.of(12) });
    // The resized canvas mints all-black; carve a white run in design mode
    // before switching to fill.
    const resized = store.getBuilder();
    builderFacade.dispatch({ target: 'builder', kind: 'toggle-design-cell', cell: Grid.tryCoord(resized.puzzle.grid, 0, 0)! });
    builderFacade.dispatch({ target: 'builder', kind: 'toggle-design-cell', cell: Grid.tryCoord(resized.puzzle.grid, 0, 1)! });
    builderFacade.dispatch({ target: 'builder', kind: 'switch-to-fill' });
    const builder = store.getBuilder();
    builderFacade.dispatch({ target: 'builder', kind: 'select-cell', cell: Grid.tryCoord(builder.puzzle.grid, 0, 0)! });
    builderFacade.dispatch({ target: 'builder', kind: 'type-letter', letter: Letter.try('A')! });

    const vm = builderFacade.builderShellVM();
    expect(vm.toolbar.gridSizeInput).toBe(12);
    expect(vm.toolbar.mode).toBe('fill');
    expect(vm.grid.cells[0]![0]!.letter).toBe('A');
  });

  describe('primitive dispatch helpers', () => {
    it('dispatchSelectCell(0,0) sets builder.cursor to (0,0)', () => {
      builderFacade.actions.toolbar.switchToFill();
      builderFacade.actions.grid.selectCell(0, 0);

      const state = store.getBuilder();
      expect(state.cursor).not.toBeNull();
      expect(state.cursor!.row).toBe(Row.of(0));
      expect(state.cursor!.col).toBe(Col.of(0));
    });

    it('builderFacade: clickCell toggles the design cell in design mode', () => {
      // True fresh boot state: the builder canvas mints all-black, and the
      // first design-mode click carves a white cell.
      const freshStore = createAppStore(
        AppState.blank(GridSize.of(15), PuzzleKey.generate(makeRng(7))),
        { rng: makeRng(8), now: () => fakeClock.now() },
        makePorts(),
      );
      const freshFacade = createBuilderFacade(freshStore);
      freshStore.dispatch({ kind: 'navigate', route: 'build' });

      expect(freshStore.getBuilder().puzzle.grid[0]![0]!.black).toBe(true);

      freshFacade.actions.grid.clickCell(0, 0);

      expect(freshStore.getBuilder().puzzle.grid[0]![0]!.black).toBe(false);
    });

    it('builderFacade: clickCell selects the cell in fill mode', () => {
      builderFacade.actions.toolbar.switchToFill();

      builderFacade.actions.grid.clickCell(0, 0);

      const state = store.getBuilder();
      expect(state.cursor).not.toBeNull();
      expect(state.cursor!.row).toBe(Row.of(0));
      expect(state.cursor!.col).toBe(Col.of(0));
    });

    it('dispatchChangeGridSize(12) updates gridSizeInput to 12', () => {
      builderFacade.actions.toolbar.changeGridSize(12);

      expect(builderFacade.builderShellVM().toolbar.gridSizeInput).toBe(12);
      expect(store.getBuilder().puzzle.gridSize).toBe(GridSize.of(12));
    });

    it('builderFacade: changeGridSize dispatches change-grid-size with the branded size for a valid value', () => {
      const dispatchSpy = vi.spyOn(store, 'dispatch');

      builderFacade.actions.toolbar.changeGridSize(12);

      expect(dispatchSpy).toHaveBeenCalledTimes(1);
      expect(dispatchSpy).toHaveBeenCalledWith({ target: 'builder', kind: 'change-grid-size', size: GridSize.of(12) });
      dispatchSpy.mockRestore();
    });

    it('builderFacade: changeGridSize rejects a size below the minimum', () => {
      const dispatchSpy = vi.spyOn(store, 'dispatch');
      const before = store.getBuilder();

      const result = builderFacade.actions.toolbar.changeGridSize(1);

      expect(result).toBe(false);
      expect(dispatchSpy).toHaveBeenCalledTimes(1);
      expect(dispatchSpy).toHaveBeenCalledWith({ kind: 'report-grid-size-failure' });
      expect(store.getBuilder()).toBe(before);
      expect(store.getToasts()).toHaveLength(1);
      expect(store.getToasts()[0]).toMatchObject({ kind: 'error', reason: { code: 'grid-size-invalid' } });
      dispatchSpy.mockRestore();
    });

    it('builderFacade: changeGridSize rejects a size above the maximum', () => {
      const dispatchSpy = vi.spyOn(store, 'dispatch');
      const before = store.getBuilder();

      const result = builderFacade.actions.toolbar.changeGridSize(26);

      expect(result).toBe(false);
      expect(dispatchSpy).toHaveBeenCalledTimes(1);
      expect(dispatchSpy).toHaveBeenCalledWith({ kind: 'report-grid-size-failure' });
      expect(store.getBuilder()).toBe(before);
      expect(store.getToasts()).toHaveLength(1);
      expect(store.getToasts()[0]).toMatchObject({ kind: 'error', reason: { code: 'grid-size-invalid' } });
      dispatchSpy.mockRestore();
    });

    it('builderFacade: changeGridSize rejects a non-integer size', () => {
      const dispatchSpy = vi.spyOn(store, 'dispatch');
      const before = store.getBuilder();

      const result = builderFacade.actions.toolbar.changeGridSize(15.5);

      expect(result).toBe(false);
      expect(dispatchSpy).toHaveBeenCalledTimes(1);
      expect(dispatchSpy).toHaveBeenCalledWith({ kind: 'report-grid-size-failure' });
      expect(store.getBuilder()).toBe(before);
      expect(store.getToasts()).toHaveLength(1);
      expect(store.getToasts()[0]).toMatchObject({ kind: 'error', reason: { code: 'grid-size-invalid' } });
      dispatchSpy.mockRestore();
    });

    it('builderFacade: changeGridSize accepts a valid size and dispatches change-grid-size', () => {
      const result = builderFacade.actions.toolbar.changeGridSize(12);

      expect(result).toBe(true);
      expect(store.getBuilder().puzzle.gridSize).toBe(GridSize.of(12));
    });

    it('builderFacade: changeGridSize rejects an out-of-range size, reports the failure and changes nothing', () => {
      const before = store.getBuilder();

      const result = builderFacade.actions.toolbar.changeGridSize(0);

      expect(result).toBe(false);
      expect(store.getBuilder()).toBe(before);
      expect(store.getToasts()).toHaveLength(1);
      expect(store.getToasts()[0]).toMatchObject({ kind: 'error', reason: { code: 'grid-size-invalid' } });
    });

    it('builderFacade: changeGridSize rejects a non-integer size the same way', () => {
      const before = store.getBuilder();

      const result = builderFacade.actions.toolbar.changeGridSize(12.7);

      expect(result).toBe(false);
      expect(store.getBuilder()).toBe(before);
      expect(store.getToasts()).toHaveLength(1);
      expect(store.getToasts()[0]).toMatchObject({ kind: 'error', reason: { code: 'grid-size-invalid' } });
    });

    it('dispatchTypeLetter("A") sets letter A on selected cell', () => {
      builderFacade.actions.toolbar.switchToFill();
      builderFacade.actions.grid.selectCell(0, 0);
      builderFacade.actions.grid.typeLetter('A');

      expect(store.getBuilder().puzzle.grid[0]![0]!.answerLetter).toEqual(Letter.try('A'));
      expect(builderFacade.builderShellVM().grid.cells[0]![0]!.letter).toBe('A');
    });

    it('dispatchTypeLetter silently drops invalid input "1"', () => {
      builderFacade.actions.toolbar.switchToFill();
      builderFacade.actions.grid.selectCell(0, 0);
      builderFacade.actions.grid.typeLetter('1');

      expect(store.getBuilder().puzzle.grid[0]![0]!.answerLetter).toBeNull();
    });

    it('dispatchBackspace dispatches backspace on selected cell', () => {
      builderFacade.actions.toolbar.switchToFill();
      builderFacade.actions.grid.selectCell(0, 0);
      builderFacade.actions.grid.typeLetter('A');
      builderFacade.actions.grid.backspace();

      expect(store.getBuilder().puzzle.grid[0]![0]!.answerLetter).toBeNull();
    });

    it('dispatchSwitchToFill flips toolbar.mode to "fill"', () => {
      expect(builderFacade.builderShellVM().toolbar.mode).toBe('design');

      builderFacade.actions.toolbar.switchToFill();

      expect(builderFacade.builderShellVM().toolbar.mode).toBe('fill');
    });

    it('dispatchSetMarker("right", "space") sets right separator to space on selected cell', () => {
      builderFacade.actions.toolbar.switchToFill();
      builderFacade.actions.grid.selectCell(0, 0);
      builderFacade.actions.toolbar.setMarker('right', 'space');

      expect(store.getBuilder().puzzle.grid[0]![0]!.marker.right).toBe('space');
    });

    it('dispatchSetMarker with the current separator clears it to none', () => {
      builderFacade.actions.toolbar.switchToFill();
      builderFacade.actions.grid.selectCell(0, 0);
      builderFacade.actions.toolbar.setMarker('right', 'space');
      builderFacade.actions.toolbar.setMarker('right', 'space');

      expect(store.getBuilder().puzzle.grid[0]![0]!.marker.right).toBe('none');
    });

    it('dispatchSetMarker dispatches nothing when cursor is null', () => {
      builderFacade.actions.toolbar.switchToFill();
      const dispatchSpy = vi.spyOn(store, 'dispatch');

      builderFacade.actions.toolbar.setMarker('right', 'space');

      expect(dispatchSpy).not.toHaveBeenCalled();
    });

    it('dispatchEditTitle("Hello") sets puzzle title to "Hello"', () => {
      builderFacade.actions.toolbar.editTitle('Hello');

      expect(store.getBuilder().puzzle.title).toEqual(Title.of('Hello'));
      expect(builderFacade.builderShellVM().title).toBe('Hello');
    });

    it('dispatchEditAuthor("Anonymous") sets puzzle author to "Anonymous"', () => {
      builderFacade.actions.toolbar.editAuthor('Anonymous');

      expect(store.getBuilder().puzzle.author).toEqual(Author.of('Anonymous'));
      expect(builderFacade.builderShellVM().author).toBe('Anonymous');
    });

    it('dispatchMoveCursor("across") moves cursor (or no-ops if no cursor)', () => {
      expect(() => builderFacade.actions.grid.moveCursor('across', 1)).not.toThrow();
    });

    it('dispatchRequestImportPuzzle passes fileContent through (blank state imports)', () => {
      const puzzle = makeCompletePuzzle(99, 2);
      const fileContent = serializeComplete(puzzle);

      expect(() => builderFacade.actions.toolbar.requestImportPuzzle(fileContent)).not.toThrow();
      expect(builderFacade.builderShellVM().toolbar.gridSizeInput).toBe(2);
    });
  });

  describe('symmetry controls', () => {
    // The suite's default fixture carves a white canvas, but symmetry
    // selection only takes on the all-black grid the fresh boot state
    // mints — these tests work from a fresh blank builder.
    function makeAllBlackFacade(): { store: AppStore; facade: BuilderFacade } {
      const freshStore = createAppStore(
        AppState.blank(GridSize.of(15), PuzzleKey.generate(makeRng(7))),
        { rng: makeRng(8), now: () => fakeClock.now() },
        makePorts(),
      );
      const facade = createBuilderFacade(freshStore);
      freshStore.dispatch({ kind: 'navigate', route: 'build' });
      return { store: freshStore, facade };
    }

    function setSymmetries(facade: BuilderFacade, symmetries: SymmetryKind[]): void {
      facade.dispatch({ target: 'builder', kind: 'set-symmetries', symmetries });
    }

    it('VM active is the generated group: 180° reads pressed under rot-90', () => {
      const { facade } = makeAllBlackFacade();
      setSymmetries(facade, ['rot-90']);

      expect(facade.builderShellVM().toolbar.symmetry.active).toEqual(['rot-180', 'rot-90']);
    });

    it('VM active is the generated group: all six read pressed under horizontal + diagonal', () => {
      const { facade } = makeAllBlackFacade();
      setSymmetries(facade, ['mirror-horizontal', 'mirror-diagonal']);

      expect(facade.builderShellVM().toolbar.symmetry.active).toEqual([
        'rot-180',
        'rot-90',
        'mirror-horizontal',
        'mirror-vertical',
        'mirror-diagonal',
        'mirror-anti-diagonal',
      ]);
    });

    it('VM canChange is the all-black fact', () => {
      // The suite's default white canvas already fails the all-black gate.
      expect(builderFacade.builderShellVM().toolbar.symmetry.canChange).toBe(false);

      const { store, facade } = makeAllBlackFacade();
      expect(facade.builderShellVM().toolbar.symmetry.canChange).toBe(true);

      facade.actions.grid.clickCell(0, 0);
      expect(Grid.isAllBlack(store.getBuilder().puzzle.grid)).toBe(false);
      expect(facade.builderShellVM().toolbar.symmetry.canChange).toBe(false);
    });

    it('VM locked: only 180° is locked under rot-90 alone', () => {
      const { facade } = makeAllBlackFacade();
      setSymmetries(facade, ['rot-90']);

      expect(facade.builderShellVM().toolbar.symmetry.locked).toEqual(['rot-180']);
    });

    it('VM locked: the four unclicked kinds are locked under horizontal + diagonal', () => {
      const { facade } = makeAllBlackFacade();
      setSymmetries(facade, ['mirror-horizontal', 'mirror-diagonal']);

      expect(facade.builderShellVM().toolbar.symmetry.locked).toEqual([
        'rot-180',
        'rot-90',
        'mirror-vertical',
        'mirror-anti-diagonal',
      ]);
    });

    it('VM locked: a lone selected kind is never locked', () => {
      const { facade } = makeAllBlackFacade();
      setSymmetries(facade, ['rot-180']);
      expect(facade.builderShellVM().toolbar.symmetry.locked).toEqual([]);

      setSymmetries(facade, ['mirror-diagonal']);
      expect(facade.builderShellVM().toolbar.symmetry.locked).toEqual([]);
    });

    it('toggleSymmetry adds an absent kind to the raw selection', () => {
      const { store, facade } = makeAllBlackFacade();
      setSymmetries(facade, ['rot-180']);
      const dispatchSpy = vi.spyOn(store, 'dispatch');

      facade.actions.toolbar.toggleSymmetry('mirror-vertical');

      expect(dispatchSpy).toHaveBeenCalledTimes(1);
      expect(dispatchSpy).toHaveBeenCalledWith({
        target: 'builder',
        kind: 'set-symmetries',
        symmetries: ['rot-180', 'mirror-vertical'],
      });
      expect(store.getBuilder().symmetries).toEqual(['rot-180', 'mirror-vertical']);
      dispatchSpy.mockRestore();
    });

    it("toggleSymmetry removes a present kind, preserving the rest's order", () => {
      const { store, facade } = makeAllBlackFacade();
      setSymmetries(facade, ['mirror-horizontal', 'rot-180', 'mirror-diagonal']);

      facade.actions.toolbar.toggleSymmetry('mirror-horizontal');

      expect(store.getBuilder().symmetries).toEqual(['rot-180', 'mirror-diagonal']);
    });

    it('toggling a locked kind is a no-op — no dispatch: removing rot-180 under rot-90', () => {
      const { store, facade } = makeAllBlackFacade();
      setSymmetries(facade, ['rot-90']);
      const before = store.getBuilder();
      const dispatchSpy = vi.spyOn(store, 'dispatch');

      facade.actions.toolbar.toggleSymmetry('rot-180');

      expect(dispatchSpy).not.toHaveBeenCalled();
      expect(store.getBuilder()).toBe(before);
      dispatchSpy.mockRestore();
    });

    it('toggling a locked kind is a no-op — no dispatch: adding mirror-vertical under horizontal + diagonal', () => {
      const { store, facade } = makeAllBlackFacade();
      setSymmetries(facade, ['mirror-horizontal', 'mirror-diagonal']);
      const before = store.getBuilder();
      const dispatchSpy = vi.spyOn(store, 'dispatch');

      facade.actions.toolbar.toggleSymmetry('mirror-vertical');

      expect(dispatchSpy).not.toHaveBeenCalled();
      expect(store.getBuilder()).toBe(before);
      dispatchSpy.mockRestore();
    });
  });

  it('builderFacade: pickFile returns text and dispatches nothing when port returns picked', async () => {
    const filePick = { pickFile: vi.fn(async () => ({ kind: 'picked' as const, text: 'known-file-content' })), readDroppedFile: vi.fn(async () => ({ kind: 'read' as const, text: '' })) };
    const ports: AppPorts = { storage: inMemoryStorage, download: stubDownload, filePick, urlLoad: { load: async () => ({ kind: 'failed', error: new Error('url load stub') }) } };
    const storeWithPick = createAppStore(
      makeBlankAppState(42),
      { rng: seededRng, now: () => fakeClock.now() },
      ports,
    );
    storeWithPick.dispatch({ kind: 'navigate', route: 'build' });
    const builderWithPick = createBuilderFacade(storeWithPick);
    const dispatchSpy = vi.spyOn(storeWithPick, 'dispatch');

    const result = await builderWithPick.pickFile();

    expect(filePick.pickFile).toHaveBeenCalledTimes(1);
    expect(result).toBe('known-file-content');
    expect(dispatchSpy).not.toHaveBeenCalled();
  });

  it('builderFacade: pickFile returns null and dispatches nothing when port returns cancelled', async () => {
    const filePick = { pickFile: async () => ({ kind: 'cancelled' as const }), readDroppedFile: async () => ({ kind: 'read' as const, text: '' }) };
    const ports: AppPorts = { storage: inMemoryStorage, download: stubDownload, filePick, urlLoad: { load: async () => ({ kind: 'failed', error: new Error('url load stub') }) } };
    const storeWithPick = createAppStore(
      makeBlankAppState(42),
      { rng: seededRng, now: () => fakeClock.now() },
      ports,
    );
    storeWithPick.dispatch({ kind: 'navigate', route: 'build' });
    const builderWithPick = createBuilderFacade(storeWithPick);
    const dispatchSpy = vi.spyOn(storeWithPick, 'dispatch');

    const result = await builderWithPick.pickFile();

    expect(result).toBeNull();
    expect(dispatchSpy).not.toHaveBeenCalled();
  });

  it('builderFacade: pickFile returns null, warns once, dispatches report-pick-failure, and surfaces error toast when port returns failed', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const filePick = { pickFile: async () => ({ kind: 'failed' as const, error: new Error('pick failed') }), readDroppedFile: async () => ({ kind: 'read' as const, text: '' }) };
    const ports: AppPorts = { storage: inMemoryStorage, download: stubDownload, filePick, urlLoad: { load: async () => ({ kind: 'failed', error: new Error('url load stub') }) } };
    const storeWithPick = createAppStore(
      makeBlankAppState(42),
      { rng: seededRng, now: () => fakeClock.now() },
      ports,
    );
    storeWithPick.dispatch({ kind: 'navigate', route: 'build' });
    const builderWithPick = createBuilderFacade(storeWithPick);
    const dispatchSpy = vi.spyOn(storeWithPick, 'dispatch');
    const builderBefore = storeWithPick.getBuilder();

    const result = await builderWithPick.pickFile();

    expect(result).toBeNull();
    expect(dispatchSpy).toHaveBeenCalledTimes(1);
    expect(dispatchSpy).toHaveBeenCalledWith({ target: 'builder', kind: 'report-pick-failure' });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith('builderFacade: pickFile failed:', new Error('pick failed'));
    expect(storeWithPick.getToasts()).toHaveLength(1);
    expect(storeWithPick.getToasts()[0]).toMatchObject({ kind: 'error', reason: { code: 'import-pick-failure' } });
    expect(storeWithPick.getBuilder()).toBe(builderBefore);
    warnSpy.mockRestore();
  });

  it('builderFacade: importDroppedFile dispatches request-import-puzzle with the port-read text when readDroppedFile succeeds', async () => {
    const file = new File([], 'puzzle.json');
    const filePick = { pickFile: async () => ({ kind: 'picked' as const, text: '' }), readDroppedFile: async () => ({ kind: 'read' as const, text: 'dropped text' }) };
    const ports: AppPorts = { storage: inMemoryStorage, download: stubDownload, filePick, urlLoad: { load: async () => ({ kind: 'failed', error: new Error('url load stub') }) } };
    const storeWithDrop = createAppStore(
      makeBlankAppState(42),
      { rng: seededRng, now: () => fakeClock.now() },
      ports,
    );
    const builderWithDrop = createBuilderFacade(storeWithDrop);
    const dispatchSpy = vi.spyOn(storeWithDrop, 'dispatch');
    storeWithDrop.dispatch({ kind: 'navigate', route: 'build' });
    dispatchSpy.mockClear();

    await builderWithDrop.actions.toolbar.importDroppedFile(file);

    expect(dispatchSpy).toHaveBeenCalledTimes(1);
    expect(dispatchSpy).toHaveBeenCalledWith({ target: 'builder', kind: 'request-import-puzzle', fileContent: 'dropped text' });
  });

  it('builderFacade: importDroppedFile dispatches report-import-read-failure, warns once, and leaves state otherwise unchanged when readDroppedFile returns failed', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const file = new File([], 'puzzle.json');
    const filePick = { pickFile: async () => ({ kind: 'picked' as const, text: '' }), readDroppedFile: async () => ({ kind: 'failed' as const, error: new Error('read error') }) };
    const ports: AppPorts = { storage: inMemoryStorage, download: stubDownload, filePick, urlLoad: { load: async () => ({ kind: 'failed', error: new Error('url load stub') }) } };
    const storeWithDrop = createAppStore(
      makeBlankAppState(42),
      { rng: seededRng, now: () => fakeClock.now() },
      ports,
    );
    const builderWithDrop = createBuilderFacade(storeWithDrop);
    storeWithDrop.dispatch({ kind: 'navigate', route: 'build' });
    const dispatchSpy = vi.spyOn(storeWithDrop, 'dispatch');
    const builderBefore = storeWithDrop.getBuilder();

    await builderWithDrop.actions.toolbar.importDroppedFile(file);

    expect(dispatchSpy).toHaveBeenCalledTimes(1);
    expect(dispatchSpy).toHaveBeenCalledWith({ target: 'builder', kind: 'report-import-read-failure' });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith('builderFacade: failed to read dropped file:', new Error('read error'));
    expect(storeWithDrop.getToasts()).toHaveLength(1);
    expect(storeWithDrop.getToasts()[0]).toMatchObject({ kind: 'error', reason: { code: 'import-read-failure' } });
    expect(storeWithDrop.getBuilder()).toBe(builderBefore);
    warnSpy.mockRestore();
  });

  it('builderFacade: saveBannerVM() returns null while the builder save health flag is unset', () => {
    expect(builderFacade.saveBannerVM()).toBeNull();
  });

  it('builderFacade: saveBannerVM() returns the builder message after report-builder-save-result { ok: false }', () => {
    store.dispatch({ kind: 'report-builder-save-result', ok: false });

    const vm = builderFacade.saveBannerVM();
    expect(vm).not.toBeNull();
    expect(vm!.message).toBe(
      'Saving failed — your Builder changes are not being kept. Download an export to keep a copy.',
    );
  });

  it('builderFacade: two createBuilderFacade instances over two appStores are independent', () => {
    const storeA = createAppStore(
      makeBlankAppState(1),
      { rng: makeRng(1), now: () => fakeClock.now() },
      makePorts(),
    );
    const a = createBuilderFacade(storeA);
    const storeB = createAppStore(
      makeBlankAppState(2),
      { rng: makeRng(2), now: () => fakeClock.now() },
      makePorts(),
    );
    const b = createBuilderFacade(storeB);

    a.dispatch({ target: 'builder', kind: 'change-grid-size', size: GridSize.of(12) });

    expect(b.builderShellVM().grid.size).toBe(15);
  });
});
