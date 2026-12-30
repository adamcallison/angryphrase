import type { Grid } from '../../../domain/grid/Grid';
import type { Word } from '../../../domain/word/Word';
import type { CellSeparator } from '../../../domain/grid/CellSeparator';
import type { AnagramModalState } from '../../../player/state/state';
import type { AnagramInputRejection } from '../../../domain/anagram/Anagram';
import { Anagram } from '../../../domain/anagram/Anagram';
import { ChainIndex } from '../../../domain/chain/ChainIndex';
import { DisplayClue } from '../../../domain/chain/DisplayClue';
import { renderDisplayClue } from './clueCopy';

type AnagramTileVM = {
  position: number;
  fixed: boolean;
  letter: string | null;
  separatorAfter: CellSeparator;
};

export type AnagramModalVM = {
  clueText: string;
  wordLength: number;
  gridSize: number;
  tiles: AnagramTileVM[];
  input: string;
  expectedUniqueLetterCounts: { letter: string; count: number }[];
  inputValid: boolean;
  scrambleEnabled: boolean;
  errorMessage: string | null;
};

function renderInputRejection(reason: AnagramInputRejection): string {
  switch (reason.kind) {
    case 'wrong-length':
      return `Input must be ${reason.expected} letters (got ${reason.got}).`;
    case 'fixed-letters-not-covered':
      return 'Input letters do not cover the fixed-position letters.';
    default: {
      // Exhaustiveness guard: a future rejection kind fails here at compile time.
      const exhaustive: never = reason;
      return exhaustive;
    }
  }
}

export function deriveAnagramModalVM(input: {
  anagramModal: AnagramModalState | null;
  grid: Grid;
  words: Word[];
}): AnagramModalVM | null {
  const { anagramModal, grid, words } = input;
  if (anagramModal === null) {
    return null;
  }

  const index = ChainIndex.build(words);

  const head = index.word(anagramModal.openedForWord);
  if (head === undefined) {
    return null;
  }

  const members = index.fromHead(head.key).members;
  const totalLength = members.reduce((sum, member) => sum + member.length, 0);

  const { entries, separators } = Anagram.buildChainModel(grid, members);
  const validation = Anagram.validateChainInput(totalLength, entries, anagramModal.input);
  const inputValid = validation.ok;
  const errorMessage = validation.ok ? null : renderInputRejection(validation.reason);

  const counts = new Map<string, { letter: string; count: number }>();
  for (const e of entries) {
    if (e.fixed && e.letter !== null) {
      const key = String(e.letter);
      const cur = counts.get(key);
      if (cur) cur.count++;
      else counts.set(key, { letter: key, count: 1 });
    }
  }

  const expectedUniqueLetterCounts = Array.from(counts.values()).sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.letter < b.letter ? -1 : 1;
  });

  const scrambled = anagramModal.scrambledArrangement;
  const last = entries.length - 1;
  const tiles = entries.map((entry, i) => {
    // Domain contract: separators.length === entries.length - 1. The last tile
    // mints its own 'none'; a missing mid-chain separator is drift, not a
    // default to mask.
    const sep: CellSeparator | undefined = i === last ? 'none' : separators[i];
    if (sep === undefined) {
      throw new Error(
        `Anagram.buildChainModel contract violated: no separator for tile ${i} of ${entries.length}`,
      );
    }
    return {
      position: i,
      fixed: entry.fixed,
      letter: entry.fixed
        ? String(entry.letter)
        : scrambled !== null
          ? (scrambled[i] == null ? null : String(scrambled[i]))
          : null,
      separatorAfter: sep,
    };
  });

  const scrambleEnabled = inputValid && entries.some((e) => !e.fixed);

  return {
    clueText: renderDisplayClue(DisplayClue.forWord(index, head)),
    wordLength: totalLength,
    gridSize: grid.length,
    tiles,
    input: anagramModal.input,
    expectedUniqueLetterCounts,
    inputValid,
    scrambleEnabled,
    errorMessage,
  };
}
