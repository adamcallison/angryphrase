import { serializeIncompleteShape, serializeCompleteShape, parsePuzzleShape } from '../../domain/format/v1';
import type { BuilderState } from '../../builder/state/state';
import type { PlayerState } from '../../player/state/state';
import type { Puzzle } from '../../domain/puzzle/Puzzle';
import { PuzzleKey } from '../../domain/puzzle/PuzzleKey';
import type { GridSize } from '../../domain/grid/GridSize';
import type { Letter } from '../../domain/letter/Letter';
import type { DisplacedClue } from '../../domain/builder/DisplacedClue';
import { Symmetry, type SymmetryKind } from '../../domain/grid/Symmetry';
import type { SettingsState } from '../../app/state/settings';

import { GridSize as GridSizeCtor } from '../../domain/grid/GridSize';
import { Letter as LetterCtor } from '../../domain/letter/Letter';

// ----- Builder snapshot -----

export type BuilderSnapshot = {
  puzzle: BuilderState['puzzle'];
  displacedClues: DisplacedClue[];
  mode: BuilderState['mode'];
  symmetries: SymmetryKind[];
};

export function serializeBuilderSnapshot(state: BuilderState): string {
  // Since format v5 the embedded puzzle's `builder` section owns the
  // selection; the wrapper no longer writes its own symmetries field (two
  // owners is the thing this codebase never tolerates). The read path still
  // honours the field for interim v4-era snapshots.
  const wrapper = {
    version: 1,
    kind: 'builder-snapshot',
    puzzle: serializeIncompleteShape(state.puzzle, state.displacedClues, state.symmetries),
    mode: state.mode,
  };
  return JSON.stringify(wrapper);
}

// The wrapper's symmetries field (2026-12-27, format v4): present → validated
// strictly (array of distinct Symmetry kinds, else the blob is corrupt and
// rejected whole); absent → the embedded parse result's selection stands in
// (v3-era snapshots carry the selection inside the embedded v3 puzzle).
function readWrapperSymmetries(raw: unknown, fallback: SymmetryKind[]): SymmetryKind[] | null {
  if (raw === undefined) {
    return fallback;
  }
  if (!Array.isArray(raw)) {
    return null;
  }
  const seen = new Set<SymmetryKind>();
  for (const entry of raw) {
    if (!Symmetry.isKind(entry) || seen.has(entry)) {
      return null;
    }
    seen.add(entry);
  }
  return [...seen];
}

export function parseBuilderSnapshot(blob: string): BuilderSnapshot | null {
  let snap: unknown;
  try {
    snap = JSON.parse(blob);
  } catch {
    return null;
  }

  if (typeof snap !== 'object' || snap === null) {
    return null;
  }

  const w = snap as { kind?: unknown; version?: unknown; puzzle?: unknown; mode?: unknown; symmetries?: unknown };
  if (w.kind !== 'builder-snapshot' || w.version !== 1) return null;

  const puzzleParsed = w.puzzle;
  const result = parsePuzzleShape(puzzleParsed);
  if (!result.ok || result.fileType !== 'incomplete') {
    return null;
  }

  const mode = w.mode;
  if (mode !== 'design' && mode !== 'fill') {
    return null;
  }

  const symmetries = readWrapperSymmetries(w.symmetries, result.symmetries);
  if (symmetries === null) {
    return null;
  }

  return {
    puzzle: result.puzzle,
    displacedClues: result.displacedClues,
    mode,
    symmetries,
  };
}

// ----- Player progress -----

type SolvingState = Extract<PlayerState, { phase: 'solving' }>;

export type PlayerProgressBlob = {
  key: PuzzleKey;
  gridSize: GridSize;
  playerLetters: (Letter | null)[][];
};

export function serializePlayerProgress(state: SolvingState): string {
  const size = Number(state.puzzle.gridSize);
  const playerLetters = state.puzzle.grid.map((row) =>
    row.map((cell) => cell.playerLetter),
  );
  return JSON.stringify({
    version: 1,
    kind: 'player-progress',
    key: state.puzzle.key,
    gridSize: size,
    playerLetters,
  });
}

export function parsePlayerProgress(blob: string): PlayerProgressBlob | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(blob);
  } catch {
    return null;
  }

  if (typeof parsed !== 'object' || parsed === null) {
    return null;
  }

  const w = parsed as { kind?: unknown; version?: unknown; key?: unknown; gridSize?: unknown; playerLetters?: unknown };
  if (w.kind !== 'player-progress' || w.version !== 1) return null;

  const keyRaw = w.key;
  const gridSizeRaw = w.gridSize;
  if (typeof keyRaw !== 'string' || typeof gridSizeRaw !== 'number') return null;

  const rawLetters = w.playerLetters;
  if (!Array.isArray(rawLetters)) return null;

  const key = PuzzleKey.try(keyRaw);
  if (key === null) return null;
  const gridSize = GridSizeCtor.try(gridSizeRaw);
  if (gridSize === null) return null;

  // Dimension contract owner: a parsed blob's playerLetters is exactly gridSize
  // rows, each exactly gridSize cells. Anything else is corruption, rejected whole.
  const size = Number(gridSize);
  if (rawLetters.length !== size) return null;

  const playerLetters: (Letter | null)[][] = [];
  for (const rawRow of rawLetters) {
    if (!Array.isArray(rawRow)) return null;
    if (rawRow.length !== size) return null;
    const row: (Letter | null)[] = [];
    for (const rawCell of rawRow) {
      if (rawCell === null) { row.push(null); continue; }
      if (typeof rawCell !== 'string') return null;
      const letter = LetterCtor.try(rawCell);
      if (letter === null) return null;
      row.push(letter);
    }
    playerLetters.push(row);
  }

  return { key, gridSize, playerLetters };
}

// ----- Player session -----

export function serializePlayerSession(puzzle: Puzzle): string {
  const wrapper = {
    version: 1,
    kind: 'player-session',
    puzzle: serializeCompleteShape(puzzle),
  };
  return JSON.stringify(wrapper);
}

export function parsePlayerSession(blob: string): Puzzle | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(blob);
  } catch {
    return null;
  }

  if (typeof parsed !== 'object' || parsed === null) {
    return null;
  }

  const w = parsed as { kind?: unknown; version?: unknown; puzzle?: unknown };
  if (w.kind !== 'player-session' || w.version !== 1) return null;

  // The Player only ever enters solving from a complete file; an incomplete
  // puzzle in a session blob is corruption, rejected whole.
  const result = parsePuzzleShape(w.puzzle);
  if (!result.ok || result.fileType !== 'complete') {
    return null;
  }

  return result.puzzle;
}

// ----- App settings -----

export function serializeAppSettings(settings: SettingsState): string {
  return JSON.stringify({
    version: 1,
    kind: 'app-settings',
    theme: settings.theme,
  });
}

export function parseAppSettings(blob: string): SettingsState | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(blob);
  } catch {
    return null;
  }

  if (typeof parsed !== 'object' || parsed === null) {
    return null;
  }

  const w = parsed as { kind?: unknown; version?: unknown; theme?: unknown };
  if (w.kind !== 'app-settings' || w.version !== 1) return null;

  const theme = w.theme;
  if (theme !== 'light' && theme !== 'dark' && theme !== 'system') {
    return null;
  }

  return { theme };
}
