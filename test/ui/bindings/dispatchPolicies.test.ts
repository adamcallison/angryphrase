import { describe, it, expect, vi } from 'vitest';
import { AppState } from '../../../src/app/state/state';
import type { AppState as AppStateType } from '../../../src/app/state/state';
import { PlayerState } from '../../../src/player/state/state';
import type { PlayerState as PlayerStateType } from '../../../src/player/state/state';
import type { BuilderState } from '../../../src/builder/state/state';
import type { PersistenceScheduler } from '../../../src/ui/bindings/persistenceScheduler';
import {
  createBuilderAutosavePolicy,
  createPlayerPersistencePolicy,
  createRouteChangePolicy,
  createSettingsSyncPolicy,
} from '../../../src/ui/bindings/dispatchPolicies';
import { serializeAppSettings } from '../../../src/ui/bindings/persistenceCodec';
import { InMemoryStoragePort } from '../../fakes/InMemoryStoragePort';
import { SeededRng } from '../../fakes/SeededRng';
import { GridSize } from '../../../src/domain/grid/GridSize';
import { PuzzleKey } from '../../../src/domain/puzzle/PuzzleKey';
import type { PuzzleKey as PuzzleKeyType } from '../../../src/domain/puzzle/PuzzleKey';
import { Puzzle } from '../../../src/domain/puzzle/Puzzle';
import type { Puzzle as PuzzleType } from '../../../src/domain/puzzle/Puzzle';
import { Cell } from '../../../src/domain/grid/Cell';
import { Grid } from '../../../src/domain/grid/Grid';
import { Row } from '../../../src/domain/grid/Row';
import { Col } from '../../../src/domain/grid/Col';
import { Letter } from '../../../src/domain/letter/Letter';
import { WordDerivation } from '../../../src/domain/word/WordDerivation';
import { Numbering } from '../../../src/domain/word/Numbering';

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

function makeAppState(seed: number): AppStateType {
  return AppState.blank(GridSize.of(15), PuzzleKey.generate(makeRng(seed)));
}

type RecordedCall =
  | { call: 'scheduleBuilderSave'; state: BuilderState }
  | { call: 'schedulePlayerSave'; state: PlayerStateType }
  | { call: 'schedulePlayerSessionSave'; puzzle: PuzzleType }
  | { call: 'flushPlayerSave' }
  | { call: 'clearPlayerSession' }
  | { call: 'clearBuilder' }
  | { call: 'clearPlayer'; key: PuzzleKeyType }
  | { call: 'flush' };

/** Records every scheduler call in order — the per-policy interaction log. */
class RecordingScheduler implements PersistenceScheduler {
  readonly calls: RecordedCall[] = [];

  scheduleBuilderSave(state: BuilderState): void {
    this.calls.push({ call: 'scheduleBuilderSave', state });
  }

  schedulePlayerSave(state: PlayerStateType): void {
    this.calls.push({ call: 'schedulePlayerSave', state });
  }

  clearBuilder(): void {
    this.calls.push({ call: 'clearBuilder' });
  }

  clearPlayer(key: PuzzleKeyType): void {
    this.calls.push({ call: 'clearPlayer', key });
  }

  flushPlayerSave(): void {
    this.calls.push({ call: 'flushPlayerSave' });
  }

  schedulePlayerSessionSave(puzzle: PuzzleType): void {
    this.calls.push({ call: 'schedulePlayerSessionSave', puzzle });
  }

  clearPlayerSession(): void {
    this.calls.push({ call: 'clearPlayerSession' });
  }

  flush(): void {
    this.calls.push({ call: 'flush' });
  }
}

describe('dispatchPolicies.ts', () => {
  it('dispatchPolicies: builder autosave schedules a builder save when the builder slice reference changed', () => {
    const scheduler = new RecordingScheduler();
    const policy = createBuilderAutosavePolicy(scheduler);
    const before = makeAppState(42);
    const changedBuilder: BuilderState = { ...before.builder, mode: 'fill' };
    const after: AppStateType = { ...before, builder: changedBuilder };

    policy(before, after);

    expect(scheduler.calls).toEqual([{ call: 'scheduleBuilderSave', state: changedBuilder }]);
  });

  it('dispatchPolicies: builder autosave schedules nothing when the builder slice reference is unchanged', () => {
    const scheduler = new RecordingScheduler();
    const policy = createBuilderAutosavePolicy(scheduler);
    const before = makeAppState(42);
    // Fresh state object, same builder slice reference — only the route moved.
    const after: AppStateType = { ...before, route: 'build' };

    policy(before, after);

    expect(scheduler.calls).toEqual([]);
  });

  it('dispatchPolicies: entering solving schedules a player save and then a session save, in that order', () => {
    const scheduler = new RecordingScheduler();
    const policy = createPlayerPersistencePolicy(scheduler);
    const before = makeAppState(42);
    const puzzle = makeCompletePuzzle(7, 3);
    const solving = PlayerState.loaded(puzzle);
    const after: AppStateType = { ...before, player: solving };

    policy(before, after);

    expect(scheduler.calls.map((c) => c.call)).toEqual(['schedulePlayerSave', 'schedulePlayerSessionSave']);
    expect(scheduler.calls[0]).toEqual({ call: 'schedulePlayerSave', state: solving });
    expect(scheduler.calls[1]).toEqual({ call: 'schedulePlayerSessionSave', puzzle });
  });

  it('dispatchPolicies: a solving→solving player change schedules only the player save (no session save)', () => {
    const scheduler = new RecordingScheduler();
    const policy = createPlayerPersistencePolicy(scheduler);
    const puzzle = makeCompletePuzzle(11, 3);
    const before: AppStateType = { ...makeAppState(42), player: PlayerState.loaded(puzzle) };
    if (before.player.phase !== 'solving') throw new Error('unreachable');
    const stillSolving: PlayerStateType = { ...before.player, typingFocusSeq: before.player.typingFocusSeq + 1 };
    const after: AppStateType = { ...before, player: stillSolving };

    policy(before, after);

    expect(scheduler.calls).toEqual([{ call: 'schedulePlayerSave', state: stillSolving }]);
  });

  it('dispatchPolicies: leaving solving flushes the pending player save before clearing the session slot', () => {
    const scheduler = new RecordingScheduler();
    const policy = createPlayerPersistencePolicy(scheduler);
    const puzzle = makeCompletePuzzle(13, 3);
    const before: AppStateType = { ...makeAppState(42), player: PlayerState.loaded(puzzle) };
    const after: AppStateType = { ...before, player: PlayerState.importScreen() };

    policy(before, after);

    expect(scheduler.calls.map((c) => c.call)).toEqual(['flushPlayerSave', 'clearPlayerSession']);
  });

  it('dispatchPolicies: a non-solving→non-solving player change schedules nothing', () => {
    const scheduler = new RecordingScheduler();
    const policy = createPlayerPersistencePolicy(scheduler);
    const before = makeAppState(42);
    if (before.player.phase !== 'import') throw new Error('unreachable');
    const anotherImport: PlayerStateType = { ...before.player };
    const after: AppStateType = { ...before, player: anotherImport };

    policy(before, after);

    expect(scheduler.calls).toEqual([]);
  });

  it('dispatchPolicies: an unchanged player slice reference schedules nothing', () => {
    const scheduler = new RecordingScheduler();
    const policy = createPlayerPersistencePolicy(scheduler);
    const before: AppStateType = { ...makeAppState(42), player: PlayerState.loaded(makeCompletePuzzle(17, 3)) };
    // Fresh state object, same player slice reference.
    const after: AppStateType = { ...before, route: 'play' };

    policy(before, after);

    expect(scheduler.calls).toEqual([]);
  });

  it('dispatchPolicies: a changed settings reference writes the blob synchronously and fires onSettingsChange', () => {
    const storage = new InMemoryStoragePort();
    const onSettingsChange = vi.fn();
    const policy = createSettingsSyncPolicy(storage, onSettingsChange);
    const before = makeAppState(42);
    const after: AppStateType = { ...before, settings: { theme: 'dark' } };

    policy(before, after);

    // Synchronous write: no timer advance, the blob is already on the port.
    expect(storage.loadAppSettings()).toEqual({ kind: 'loaded', value: serializeAppSettings({ theme: 'dark' }) });
    expect(onSettingsChange).toHaveBeenCalledTimes(1);
    expect(onSettingsChange).toHaveBeenCalledWith({ theme: 'dark' });
  });

  it('dispatchPolicies: an unchanged settings reference writes nothing and fires no callback', () => {
    const storage = new InMemoryStoragePort();
    const onSettingsChange = vi.fn();
    const policy = createSettingsSyncPolicy(storage, onSettingsChange);
    const before = makeAppState(42);
    // Fresh state object, same settings slice reference.
    const after: AppStateType = { ...before, route: 'play' };

    policy(before, after);

    expect(storage.loadAppSettings()).toEqual({ kind: 'absent' });
    expect(onSettingsChange).not.toHaveBeenCalled();
  });

  it('dispatchPolicies: a failed settings write is warn-only and still fires onSettingsChange', () => {
    const storage = new InMemoryStoragePort();
    const onSettingsChange = vi.fn();
    const policy = createSettingsSyncPolicy(storage, onSettingsChange);
    const before = makeAppState(42);
    const after: AppStateType = { ...before, settings: { theme: 'dark' } };
    storage.nextWriteError = new Error('settings quota');
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    policy(before, after);

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith('appStore: app-settings persistence write failed', expect.any(Error));
    expect(onSettingsChange).toHaveBeenCalledTimes(1);
    expect(onSettingsChange).toHaveBeenCalledWith({ theme: 'dark' });
    expect(storage.loadAppSettings()).toEqual({ kind: 'absent' });

    warnSpy.mockRestore();
  });

  it('dispatchPolicies: with no onSettingsChange callback the write still lands and nothing throws', () => {
    const storage = new InMemoryStoragePort();
    const policy = createSettingsSyncPolicy(storage, undefined);
    const before = makeAppState(42);
    const after: AppStateType = { ...before, settings: { theme: 'light' } };

    expect(() => policy(before, after)).not.toThrow();

    expect(storage.loadAppSettings()).toEqual({ kind: 'loaded', value: serializeAppSettings({ theme: 'light' }) });
  });

  it('dispatchPolicies: a route value change fires onRouteChange with the new route', () => {
    const onRouteChange = vi.fn();
    const policy = createRouteChangePolicy(onRouteChange);
    const before = makeAppState(42);
    const after: AppStateType = { ...before, route: 'play' };

    policy(before, after);

    expect(onRouteChange).toHaveBeenCalledTimes(1);
    expect(onRouteChange).toHaveBeenCalledWith('play');
  });

  it('dispatchPolicies: a fresh state object with the same route value fires nothing (compare by value, not identity)', () => {
    const onRouteChange = vi.fn();
    const policy = createRouteChangePolicy(onRouteChange);
    const before = makeAppState(42);
    // A navigate landing on the current route still spreads a fresh object.
    const after: AppStateType = { ...before, route: before.route };

    policy(before, after);

    expect(onRouteChange).not.toHaveBeenCalled();
  });

  it('dispatchPolicies: with no onRouteChange callback nothing throws', () => {
    const policy = createRouteChangePolicy(undefined);
    const before = makeAppState(42);
    const after: AppStateType = { ...before, route: 'build' };

    expect(() => policy(before, after)).not.toThrow();
  });
});
