import { describe, expect, it } from 'vitest';
import { cellKey } from '../../../src/domain/grid/CellKey';
import { Col } from '../../../src/domain/grid/Col';
import { GridSize } from '../../../src/domain/grid/GridSize';
import { Row } from '../../../src/domain/grid/Row';
import type { CellExtent, SymmetryKind } from '../../../src/domain/grid/Symmetry';
import { Symmetry } from '../../../src/domain/grid/Symmetry';

const SIZE = GridSize.of(5);

function cell(r: number, c: number): CellExtent {
  return { row: Row.of(r), col: Col.of(c) };
}

function keys(cells: readonly CellExtent[]): string[] {
  return cells.map((x) => cellKey(x.row, x.col));
}

describe('Symmetry', () => {
  describe('isKind', () => {
    it('is true for each of the six literals and false for everything else', () => {
      const kinds: readonly SymmetryKind[] = [
        'rot-180',
        'rot-90',
        'mirror-horizontal',
        'mirror-vertical',
        'mirror-diagonal',
        'mirror-anti-diagonal',
      ];
      for (const kind of kinds) {
        expect(Symmetry.isKind(kind)).toBe(true);
      }
      // Total over unknown: true iff one of the six literals.
      const rejects: unknown[] = [
        'rot-180 ', // near-miss: trailing space
        'Rot-180', // near-miss: case
        'rot-45', // non-kind string
        180,
        null,
        undefined,
        { kind: 'rot-180' },
      ];
      for (const value of rejects) {
        expect(Symmetry.isKind(value)).toBe(false);
      }
    });
  });

  describe('apply — the six coordinate maps on a 5×5 grid', () => {
    // Two probes: the corner (0, 0) and a generic cell (1, 0) that no map
    // leaves fixed — together they distinguish all six maps.
    const probes = [cell(0, 0), cell(1, 0)];

    it('rot-180 maps (r, c) → (n−1−r, n−1−c)', () => {
      expect(keys(Symmetry.apply('rot-180', SIZE, probes))).toEqual(['0,0', '1,0', '4,4', '3,4']);
    });

    it('rot-90 maps (r, c) → (n−1−c, r)', () => {
      expect(keys(Symmetry.apply('rot-90', SIZE, probes))).toEqual(['0,0', '1,0', '4,0', '4,1']);
    });

    it('mirror-horizontal maps (r, c) → (n−1−r, c) (top↔bottom flip)', () => {
      expect(keys(Symmetry.apply('mirror-horizontal', SIZE, probes))).toEqual([
        '0,0', '1,0', '4,0', '3,0',
      ]);
    });

    it('mirror-vertical maps (r, c) → (r, n−1−c) (left↔right flip)', () => {
      expect(keys(Symmetry.apply('mirror-vertical', SIZE, probes))).toEqual([
        '0,0', '1,0', '0,4', '1,4',
      ]);
    });

    it('mirror-diagonal maps (r, c) → (c, r) (transpose)', () => {
      expect(keys(Symmetry.apply('mirror-diagonal', SIZE, probes))).toEqual(['0,0', '1,0', '0,1']);
    });

    it('mirror-anti-diagonal maps (r, c) → (n−1−c, n−1−r)', () => {
      expect(keys(Symmetry.apply('mirror-anti-diagonal', SIZE, probes))).toEqual([
        '0,0', '1,0', '4,4', '4,3',
      ]);
    });

    it('is monotone (input included) and dedupes through cellKey', () => {
      expect(keys(Symmetry.apply('rot-180', SIZE, [cell(0, 0), cell(1, 1)]))).toEqual([
        '0,0', '1,1', '4,4', '3,3',
      ]);
      // A fixed point (the corner is on the diagonal) dedupes against its own image.
      expect(keys(Symmetry.apply('mirror-diagonal', SIZE, [cell(0, 0)]))).toEqual(['0,0']);
      // Duplicate inputs collapse.
      expect(Symmetry.apply('rot-180', SIZE, [cell(2, 2), cell(2, 2)])).toHaveLength(1);
    });
  });

  describe('effective — the generated group’s named kinds, canonical order out', () => {
    it("['rot-90'] implies rot-180 (the simplest instance)", () => {
      expect(Symmetry.effective(['rot-90'])).toEqual(['rot-180', 'rot-90']);
    });

    it('a single mirror implies only itself', () => {
      const mirrors = [
        'mirror-horizontal',
        'mirror-vertical',
        'mirror-diagonal',
        'mirror-anti-diagonal',
      ] as const;
      for (const kind of mirrors) {
        expect(Symmetry.effective([kind])).toEqual([kind]);
      }
    });

    it("['mirror-horizontal', 'mirror-vertical'] generates the 4-element group incl. rot-180 (order-insensitive in)", () => {
      const expected = ['rot-180', 'mirror-horizontal', 'mirror-vertical'];
      expect(Symmetry.effective(['mirror-horizontal', 'mirror-vertical'])).toEqual(expected);
      expect(Symmetry.effective(['mirror-vertical', 'mirror-horizontal'])).toEqual(expected);
    });

    it("['mirror-horizontal', 'mirror-diagonal'] generates all six (45°-offset mirrors)", () => {
      expect(Symmetry.effective(['mirror-horizontal', 'mirror-diagonal'])).toEqual([
        'rot-180',
        'rot-90',
        'mirror-horizontal',
        'mirror-vertical',
        'mirror-diagonal',
        'mirror-anti-diagonal',
      ]);
    });

    it("['mirror-diagonal', 'mirror-anti-diagonal'] generates the 4-element group incl. rot-180", () => {
      expect(Symmetry.effective(['mirror-diagonal', 'mirror-anti-diagonal'])).toEqual([
        'rot-180',
        'mirror-diagonal',
        'mirror-anti-diagonal',
      ]);
    });

    it("['rot-180', 'mirror-horizontal'] generates mirror-vertical too", () => {
      expect(Symmetry.effective(['rot-180', 'mirror-horizontal'])).toEqual([
        'rot-180',
        'mirror-horizontal',
        'mirror-vertical',
      ]);
    });
  });

  describe('closure', () => {
    it('the empty active set returns the input cells (content-equal, fresh array)', () => {
      const input = [cell(0, 0), cell(1, 2)];
      const out = Symmetry.closure([], SIZE, input);
      expect(out).not.toBe(input);
      expect(out).toEqual(input);
    });

    it('each lone kind’s single-cell orbit on a generic 5×5 seed', () => {
      const seed = cell(1, 0);
      expect(keys(Symmetry.closure(['rot-180'], SIZE, [seed]))).toEqual(['1,0', '3,4']);
      // rot-90 implies rot-180 (closure applies effective), so its orbit is
      // the full 4-point rotation orbit, not the lone 90° image.
      const orbit90 = Symmetry.closure(['rot-90'], SIZE, [seed]);
      expect(new Set(keys(orbit90))).toEqual(new Set(['1,0', '4,1', '3,4', '0,3']));
      expect(orbit90).toHaveLength(4);
      expect(keys(Symmetry.closure(['mirror-horizontal'], SIZE, [seed]))).toEqual(['1,0', '3,0']);
      expect(keys(Symmetry.closure(['mirror-vertical'], SIZE, [seed]))).toEqual(['1,0', '1,4']);
      expect(keys(Symmetry.closure(['mirror-diagonal'], SIZE, [seed]))).toEqual(['1,0', '0,1']);
      expect(keys(Symmetry.closure(['mirror-anti-diagonal'], SIZE, [seed]))).toEqual(['1,0', '4,3']);
    });

    it('the odd-grid centre is its own image under rot-180 and rot-90', () => {
      const centre = cell(2, 2);
      expect(keys(Symmetry.closure(['rot-180'], SIZE, [centre]))).toEqual(['2,2']);
      expect(keys(Symmetry.closure(['rot-90'], SIZE, [centre]))).toEqual(['2,2']);
    });

    it('cells on a mirror axis are fixed points: diagonal, anti-diagonal, centre row, centre column', () => {
      expect(keys(Symmetry.closure(['mirror-diagonal'], SIZE, [cell(1, 1)]))).toEqual(['1,1']);
      expect(keys(Symmetry.closure(['mirror-anti-diagonal'], SIZE, [cell(0, 4)]))).toEqual(['0,4']);
      expect(keys(Symmetry.closure(['mirror-horizontal'], SIZE, [cell(2, 0)]))).toEqual(['2,0']);
      expect(keys(Symmetry.closure(['mirror-vertical'], SIZE, [cell(0, 2)]))).toEqual(['0,2']);
    });

    it('mirror-horizontal + mirror-vertical yields the 4-cell orbit (the 180° images fall out)', () => {
      const out = Symmetry.closure(['mirror-horizontal', 'mirror-vertical'], SIZE, [cell(0, 1)]);
      expect(new Set(keys(out))).toEqual(new Set(['0,1', '4,1', '0,3', '4,3']));
      expect(out).toHaveLength(4);
    });

    it('mirror-diagonal + mirror-anti-diagonal likewise yields the 4-cell orbit', () => {
      const out = Symmetry.closure(['mirror-diagonal', 'mirror-anti-diagonal'], SIZE, [cell(0, 1)]);
      expect(new Set(keys(out))).toEqual(new Set(['0,1', '1,0', '3,4', '4,3']));
      expect(out).toHaveLength(4);
    });

    it('rot-90 + mirror-horizontal yields the full 8-cell orbit', () => {
      const out = Symmetry.closure(['rot-90', 'mirror-horizontal'], SIZE, [cell(0, 1)]);
      expect(new Set(keys(out))).toEqual(
        new Set(['0,1', '3,0', '4,3', '1,4', '4,1', '0,3', '1,0', '3,4']),
      );
      expect(out).toHaveLength(8);
    });

    it('mirror-horizontal + mirror-diagonal likewise yields the full 8-cell orbit (the 45°-pair theorem)', () => {
      const out = Symmetry.closure(['mirror-horizontal', 'mirror-diagonal'], SIZE, [cell(0, 1)]);
      expect(new Set(keys(out))).toEqual(
        new Set(['0,1', '3,0', '4,3', '1,4', '4,1', '0,3', '1,0', '3,4']),
      );
      expect(out).toHaveLength(8);
    });

    it('rot-90 alone already yields the 180° image in the closure (the implication theorem)', () => {
      const out = Symmetry.closure(['rot-90'], SIZE, [cell(0, 1)]);
      expect(new Set(keys(out))).toEqual(new Set(['0,1', '3,0', '4,3', '1,4']));
      expect(out).toHaveLength(4);
    });

    it('applies effective: raw [mirror-horizontal, mirror-diagonal] behaves as the full six-kind group', () => {
      const raw = ['mirror-horizontal', 'mirror-diagonal'] as const;
      const full: readonly SymmetryKind[] = [
        'rot-180',
        'rot-90',
        'mirror-horizontal',
        'mirror-vertical',
        'mirror-diagonal',
        'mirror-anti-diagonal',
      ];
      const seed = [cell(0, 1)];
      expect(keys(Symmetry.closure(raw, SIZE, seed))).toEqual(keys(Symmetry.closure(full, SIZE, seed)));
    });
  });
});
