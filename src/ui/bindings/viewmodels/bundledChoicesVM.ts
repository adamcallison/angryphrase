import type { BundledPuzzle } from '../bundledPuzzles';

export type BundledChoiceVM = {
  id: string;
  title: string;
};

export function deriveBundledChoices(bundled: BundledPuzzle[]): BundledChoiceVM[] {
  return bundled.map((b) => ({ id: b.id, title: String(b.title) }));
}
