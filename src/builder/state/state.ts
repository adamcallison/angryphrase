import type { GridSize } from '../../domain/grid/GridSize';
import type { Cursor } from '../../domain/grid/Cursor';
import type { SymmetryKind } from '../../domain/grid/Symmetry';
import { Puzzle } from '../../domain/puzzle/Puzzle';
import type { PuzzleKey } from '../../domain/puzzle/PuzzleKey';
import type { DisplacedClue } from '../../domain/builder/DisplacedClue';
import type { WordKey } from '../../domain/word/WordKey';
import type { DisplacedClueId } from '../../domain/builder/DisplacedClueId';

export type BuilderMode = 'design' | 'fill';

export type BuilderSubMode =
  | { kind: 'none' }
  | { kind: 'join'; source: WordKey }
  | { kind: 'reattach'; displacedClueId: DisplacedClueId };

export type BuilderState = {
  puzzle: Puzzle;
  displacedClues: DisplacedClue[];
  mode: BuilderMode;
  symmetries: SymmetryKind[];   // the raw user selection — NOT the effective set
  subMode: BuilderSubMode;
  cursor: Cursor;
  typingFocusSeq: number;
};

export const BuilderState: {
  blank(size: GridSize, key: PuzzleKey): BuilderState;
  isBlank(s: BuilderState): boolean;
} = {
  blank(size, key) {
    return {
      puzzle: Puzzle.blank(size, key),
      displacedClues: [],
      mode: 'design',
      symmetries: [],
      subMode: { kind: 'none' },
      cursor: null,
      typingFocusSeq: 0,
    };
  },

  isBlank(s) {
    return Puzzle.isBlank(s.puzzle) && s.displacedClues.length === 0;
  },
};
