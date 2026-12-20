import { cellKey } from './CellKey';
import { Col } from './Col';
import type { GridSize } from './GridSize';
import { Row } from './Row';

export type SymmetryKind =
  | 'rot-180'
  | 'rot-90'
  | 'mirror-horizontal'
  | 'mirror-vertical'
  | 'mirror-diagonal'
  | 'mirror-anti-diagonal';

// Minimal cell extent — structurally { row, col }, so CellCoord satisfies it
// with no cast (the WordGeometry/WordExtent idiom). This module is not on
// CellCoord (Grid.tryCoord stays its only minter) and never imports
// domain/brand: image coordinates are minted through Row.of / Col.of only.
export type CellExtent = { row: Row; col: Col };

// A coordinate expression: one of r, n−1−r, c, n−1−c. Every map of the
// square's symmetry group sends each output coordinate to one of these four
// forms, so a pair of expressions is a complete, size-independent
// representation of a map — the shape composition needs, since `effective`
// has no grid size to evaluate at.
type CoordExpr = { src: 'r' | 'c'; flip: boolean };
type CoordMap = { row: CoordExpr; col: CoordExpr };

// The six named maps, one table as the single source of truth: `effective`
// composes these symbolically; `apply`/`closure` evaluate them at the grid
// size. rot-90 is one of the two 90° forms; the other is its inverse and
// yields the same closure, so it is documented here, not parameterised.
const KIND_MAPS: Record<SymmetryKind, CoordMap> = {
  'rot-180': { row: { src: 'r', flip: true }, col: { src: 'c', flip: true } },
  'rot-90': { row: { src: 'c', flip: true }, col: { src: 'r', flip: false } },
  'mirror-horizontal': { row: { src: 'r', flip: true }, col: { src: 'c', flip: false } },
  'mirror-vertical': { row: { src: 'r', flip: false }, col: { src: 'c', flip: true } },
  'mirror-diagonal': { row: { src: 'c', flip: false }, col: { src: 'r', flip: false } },
  'mirror-anti-diagonal': { row: { src: 'c', flip: true }, col: { src: 'r', flip: true } },
};

const CANONICAL_ORDER: readonly SymmetryKind[] = [
  'rot-180',
  'rot-90',
  'mirror-horizontal',
  'mirror-vertical',
  'mirror-diagonal',
  'mirror-anti-diagonal',
];

const KIND_STRINGS: ReadonlySet<string> = new Set<string>(CANONICAL_ORDER);

// Map identity by expression pair — each of the square's eight symmetry maps
// has a distinct pair.
function exprKey(e: CoordExpr): string {
  return e.flip ? e.src.toUpperCase() : e.src;
}

function mapKey(m: CoordMap): string {
  return `${exprKey(m.row)}${exprKey(m.col)}`;
}

// compose(a, b) = a after b: each of a's coordinate expressions with r and c
// replaced by b's images of them. Double flips cancel (n−1−(n−1−x) = x), so
// composition stays within the four expression forms.
function compose(a: CoordMap, b: CoordMap): CoordMap {
  return { row: subst(a.row, b), col: subst(a.col, b) };
}

function subst(e: CoordExpr, b: CoordMap): CoordExpr {
  const target = e.src === 'r' ? b.row : b.col;
  return { src: target.src, flip: e.flip !== target.flip };
}

function evalExpr(e: CoordExpr, cell: CellExtent, n: number): number {
  const base = e.src === 'r' ? cell.row : cell.col;
  return e.flip ? n - 1 - base : base;
}

// Image of one cell under one named map at a concrete grid size. Always in
// range for a square grid of that size, so Row.of / Col.of's throw-is-a-bug
// contract holds — an out-of-range image means the caller passed a cell from
// outside the grid they sized the call with.
function image(kind: SymmetryKind, n: number, cell: CellExtent): CellExtent {
  const map = KIND_MAPS[kind];
  return { row: Row.of(evalExpr(map.row, cell, n)), col: Col.of(evalExpr(map.col, cell, n)) };
}

export const Symmetry: {
  isKind(value: unknown): value is SymmetryKind;
  effective(active: readonly SymmetryKind[]): SymmetryKind[];
  apply(kind: SymmetryKind, size: GridSize, cells: readonly CellExtent[]): CellExtent[];
  closure(active: readonly SymmetryKind[], size: GridSize, cells: readonly CellExtent[]): CellExtent[];
} = {
  isKind(value: unknown): value is SymmetryKind {
    return typeof value === 'string' && KIND_STRINGS.has(value);
  },

  // The implication owner: every named kind contained in the group the
  // selection generates. The composition fixpoint closes the selected maps
  // under composition until nothing new appears — at most the 8 maps of the
  // square's symmetry group (every generator has finite order, so inverses
  // are powers and the composition closure is the generated group).
  effective(active: readonly SymmetryKind[]): SymmetryKind[] {
    const maps = new Map<string, CoordMap>();
    for (const kind of active) {
      const map = KIND_MAPS[kind];
      maps.set(mapKey(map), map);
    }
    let changed = true;
    while (changed) {
      changed = false;
      const current = [...maps.values()];
      for (const a of current) {
        for (const b of current) {
          const composed = compose(a, b);
          const key = mapKey(composed);
          if (!maps.has(key)) {
            maps.set(key, composed);
            changed = true;
          }
        }
      }
    }
    return CANONICAL_ORDER.filter((kind) => maps.has(mapKey(KIND_MAPS[kind])));
  },

  // Monotone: the input collection ∪ the image collection, deduped through
  // cellKey (the single owner of the two-part key format).
  apply(kind: SymmetryKind, size: GridSize, cells: readonly CellExtent[]): CellExtent[] {
    const n = Number(size);
    const seen = new Set<string>();
    const out: CellExtent[] = [];
    const add = (c: CellExtent): void => {
      const key = cellKey(c.row, c.col);
      if (!seen.has(key)) {
        seen.add(key);
        out.push(c);
      }
    };
    for (const c of cells) add(c);
    for (const c of cells) add(image(kind, n, c));
    return out;
  },

  // The enforcement-site primitive: the least fixpoint of applying each
  // kind of effective(active) over the growing set until no new cell
  // appears. The implication is applied here, so no caller can forget it.
  closure(
    active: readonly SymmetryKind[],
    size: GridSize,
    cells: readonly CellExtent[],
  ): CellExtent[] {
    const kinds = Symmetry.effective(active);
    const n = Number(size);
    const seen = new Set<string>();
    const out: CellExtent[] = [];
    const add = (c: CellExtent): boolean => {
      const key = cellKey(c.row, c.col);
      if (seen.has(key)) return false;
      seen.add(key);
      out.push(c);
      return true;
    };
    for (const c of cells) add(c);
    // Round-based fixpoint: apply every effective kind to the cells the
    // previous round added, until a round adds nothing. The set grows
    // monotonically, bounded by the grid's cell count; a single seed's
    // orbit is at most 8 (the order of the square's symmetry group).
    let frontier = [...out];
    while (frontier.length > 0) {
      const added: CellExtent[] = [];
      for (const kind of kinds) {
        for (const c of frontier) {
          const img = image(kind, n, c);
          if (add(img)) added.push(img);
        }
      }
      frontier = added;
    }
    return out;
  },
};
