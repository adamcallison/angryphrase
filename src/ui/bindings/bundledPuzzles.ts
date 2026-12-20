import { parsePuzzle } from '../../domain/format/v1Json';
import type { Title } from '../../domain/puzzle/Title';
import type { Author } from '../../domain/puzzle/Author';

export type BundledPuzzle = {
  id: string;
  title: Title;
  author: Author;
  fileContent: string;
};

// The single sanctioned import.meta.glob site, riding the boundary matrix's
// `assets` area (tools/boundaries.js), value-granted to this layer. The
// explicit <string> selects vite's eager-generic overload so the ?raw query's
// string contents type-check at the call rather than needing a cast.
export function collectBundledPuzzleFiles(): Record<string, string> {
  return import.meta.glob<string>('../../assets/included_puzzles/*.json', {
    query: '?raw',
    import: 'default',
    eager: true,
  });
}

// Fail-soft at the seam: a bundled file is developer-controlled but
// auto-inclusion has no review gate, so a bad file is warned about and
// dropped rather than crashing boot. The gate mirrors handleImportPuzzle
// exactly: parsePuzzle ok AND fileType 'complete'.
export function parseBundledPuzzles(files: Record<string, string>): BundledPuzzle[] {
  const bundled: BundledPuzzle[] = [];

  for (const [key, fileContent] of Object.entries(files).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const id = key.split('/').pop() ?? key;
    const result = parsePuzzle(fileContent);
    if (!result.ok || result.fileType !== 'complete') {
      console.warn(`bundledPuzzles: skipping bundled file "${id}" (not a valid complete puzzle)`);
      continue;
    }
    bundled.push({ id, title: result.puzzle.title, author: result.puzzle.author, fileContent });
  }

  return bundled;
}
