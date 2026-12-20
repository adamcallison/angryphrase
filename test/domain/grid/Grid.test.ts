import { describe, expect, it } from 'vitest';
import type { CellCoord } from '../../../src/domain/grid/CellCoord';
import { Cell } from '../../../src/domain/grid/Cell';
import { Col } from '../../../src/domain/grid/Col';
import { Grid } from '../../../src/domain/grid/Grid';
import { GridSize } from '../../../src/domain/grid/GridSize';
import { Row } from '../../../src/domain/grid/Row';
import { whiteGrid } from '../../helpers/whiteGrid';

describe('Grid', () => {
  function blankGrid(size: number): Grid {
    return whiteGrid(GridSize.of(size));
  }

  it('Grid.black(size) produces size×size grid of black cells', () => {
    const grid = Grid.black(GridSize.of(5));
    expect(grid).toHaveLength(5);
    for (const row of grid) {
      expect(row).toHaveLength(5);
      for (const cell of row) {
        expect(cell).toEqual(Cell.black());
      }
    }
  });

  it('Grid.black(2) and black(25) hit the bounds', () => {
    const small = Grid.black(GridSize.of(2));
    expect(small).toHaveLength(2);
    expect(small[0]).toHaveLength(2);

    const large = Grid.black(GridSize.of(25));
    expect(large).toHaveLength(25);
    expect(large[0]).toHaveLength(25);
  });

  it('isAllBlack is true for Grid.black(size)', () => {
    expect(Grid.isAllBlack(Grid.black(GridSize.of(4)))).toBe(true);
  });

  it('isAllBlack is false when one cell is white', () => {
    const grid = Grid.setCell(
      Grid.black(GridSize.of(4)),
      Row.of(2),
      Col.of(1),
      Cell.white()
    );
    expect(Grid.isAllBlack(grid)).toBe(false);
  });

  it('isAllBlack is false for a letterless grid with a single white cell', () => {
    const size = 4;
    const updates: Array<{ row: Row; col: Col; cell: Cell }> = [];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (r === 1 && c === 2) continue;
        updates.push({ row: Row.of(r), col: Col.of(c), cell: Cell.black() });
      }
    }
    const grid = Grid.updateCells(blankGrid(size), updates);

    const white = Grid.cellAt(grid, Row.of(1), Col.of(2));
    expect(Cell.isWhite(white)).toBe(true);
    expect(white.answerLetter).toBeNull();
    expect(white.playerLetter).toBeNull();

    expect(Grid.isAllBlack(grid)).toBe(false);
  });

  it('Grid.cellAt returns the cell at (row, col)', () => {
    const grid = blankGrid(3);
    const cell = Grid.cellAt(grid, Row.of(1), Col.of(2));
    expect(Cell.isWhite(cell)).toBe(true);
  });

  it('Grid.cellAt throws RangeError on out-of-bounds', () => {
    const grid = blankGrid(3);
    expect(() => Grid.cellAt(grid, Row.of(-1), Col.of(0))).toThrow(RangeError);
    expect(() => Grid.cellAt(grid, Row.of(0), Col.of(-1))).toThrow(RangeError);
    expect(() => Grid.cellAt(grid, Row.of(3), Col.of(0))).toThrow(RangeError);
    expect(() => Grid.cellAt(grid, Row.of(0), Col.of(3))).toThrow(RangeError);
  });

  it('Grid.setCell returns a new grid with the cell replaced; original grid unchanged', () => {
    const grid = blankGrid(3);
    const black = Cell.black();
    const updated = Grid.setCell(grid, Row.of(1), Col.of(1), black);

    expect(updated).not.toBe(grid);
    expect(updated[1]).not.toBe(grid[1]);
    expect(updated[0]).toBe(grid[0]);
    expect(updated[2]).toBe(grid[2]);

    expect(Cell.isWhite(Grid.cellAt(grid, Row.of(1), Col.of(1)))).toBe(true);
    expect(Grid.cellAt(updated, Row.of(1), Col.of(1)).black).toBe(true);
  });

  it('Grid.setCell throws RangeError on out-of-bounds', () => {
    const grid = blankGrid(3);
    const black = Cell.black();
    expect(() => Grid.setCell(grid, Row.of(-1), Col.of(0), black)).toThrow(RangeError);
    expect(() => Grid.setCell(grid, Row.of(0), Col.of(-1), black)).toThrow(RangeError);
    expect(() => Grid.setCell(grid, Row.of(3), Col.of(0), black)).toThrow(RangeError);
    expect(() => Grid.setCell(grid, Row.of(0), Col.of(3), black)).toThrow(RangeError);
  });

  it('Grid.withinBounds returns true for in-bounds, false for out-of-bounds and negative', () => {
    const grid = blankGrid(3);
    expect(Grid.withinBounds(grid, Row.of(0), Col.of(0))).toBe(true);
    expect(Grid.withinBounds(grid, Row.of(2), Col.of(2))).toBe(true);
    expect(Grid.withinBounds(grid, Row.of(3), Col.of(0))).toBe(false);
    expect(Grid.withinBounds(grid, Row.of(0), Col.of(3))).toBe(false);
    // Defensive negative bounds: the public constructors reject negatives,
    // so we assert through the function using type casts.
    expect(Grid.withinBounds(grid, -1 as Row, Col.of(0))).toBe(false);
    expect(Grid.withinBounds(grid, Row.of(0), -1 as Col)).toBe(false);
  });

  it('Grid.updateCells returns the same grid reference when updates is empty', () => {
    const g = blankGrid(3);
    expect(Grid.updateCells(g, [])).toBe(g);
  });

  it('Grid.updateCells applies all updates and leaves other cells unchanged', () => {
    const g = blankGrid(3);
    const updates = [
      { row: Row.of(0), col: Col.of(0), cell: Cell.black() },
      { row: Row.of(1), col: Col.of(1), cell: Cell.black() },
      { row: Row.of(2), col: Col.of(2), cell: Cell.black() },
    ];
    const result = Grid.updateCells(g, updates);

    expect(Grid.cellAt(result, Row.of(0), Col.of(0)).black).toBe(true);
    expect(Grid.cellAt(result, Row.of(1), Col.of(1)).black).toBe(true);
    expect(Grid.cellAt(result, Row.of(2), Col.of(2)).black).toBe(true);

    expect(Cell.isWhite(Grid.cellAt(result, Row.of(0), Col.of(1)))).toBe(true);
    expect(Cell.isWhite(Grid.cellAt(result, Row.of(1), Col.of(0)))).toBe(true);
    expect(Cell.isWhite(Grid.cellAt(result, Row.of(1), Col.of(2)))).toBe(true);
  });

  it('Grid.updateCells clones each touched row once; untouched rows keep reference', () => {
    const g = blankGrid(3);
    const updates = [
      { row: Row.of(0), col: Col.of(0), cell: Cell.black() },
      { row: Row.of(2), col: Col.of(2), cell: Cell.black() },
    ];
    const result = Grid.updateCells(g, updates);

    expect(result[0]).not.toBe(g[0]);
    expect(result[2]).not.toBe(g[2]);
    expect(result[1]).toBe(g[1]);
  });

  it('Grid.updateCells clones the outer grid array once', () => {
    const g = blankGrid(3);
    const updates = [{ row: Row.of(0), col: Col.of(0), cell: Cell.black() }];
    const result = Grid.updateCells(g, updates);

    expect(result).not.toBe(g);
  });

  describe('Grid.tryCoord', () => {
    it('Grid.tryCoord mints a CellCoord with the branded row/col for in-bounds input', () => {
      const grid = blankGrid(15);
      const coord: CellCoord | null = Grid.tryCoord(grid, 3, 7);

      expect(coord).not.toBeNull();
      expect(Number(coord!.row)).toBe(3);
      expect(Number(coord!.col)).toBe(7);
    });

    it('Grid.tryCoord returns null on negative row / negative col', () => {
      const grid = blankGrid(15);
      expect(Grid.tryCoord(grid, -1, 5)).toBeNull();
      expect(Grid.tryCoord(grid, 5, -1)).toBeNull();
    });

    it('Grid.tryCoord returns null on non-integer input', () => {
      const grid = blankGrid(15);
      expect(Grid.tryCoord(grid, 1.5, 5)).toBeNull();
      expect(Grid.tryCoord(grid, 5, 1.5)).toBeNull();
      expect(Grid.tryCoord(grid, Number.NaN, 5)).toBeNull();
      expect(Grid.tryCoord(grid, 5, Number.NaN)).toBeNull();
    });

    it('Grid.tryCoord returns null for in-range-but-out-of-grid coordinates', () => {
      const defaultGrid = blankGrid(15);
      expect(Grid.tryCoord(defaultGrid, 15, 14)).toBeNull();
      expect(Grid.tryCoord(defaultGrid, 14, 15)).toBeNull();

      const smallGrid = blankGrid(2);
      expect(Grid.tryCoord(smallGrid, 1, 2)).toBeNull();
      expect(Grid.tryCoord(smallGrid, 2, 1)).toBeNull();
    });

    it('Grid.tryCoord accepts every corner of the grid', () => {
      const grid = blankGrid(15);
      const topLeft = Grid.tryCoord(grid, 0, 0);
      const bottomRight = Grid.tryCoord(grid, 14, 14);

      expect(topLeft).not.toBeNull();
      expect(Number(topLeft!.row)).toBe(0);
      expect(Number(topLeft!.col)).toBe(0);

      expect(bottomRight).not.toBeNull();
      expect(Number(bottomRight!.row)).toBe(14);
      expect(bottomRight!.col).toBe(14);
    });
  });

  it('Grid.updateCells throws RangeError when any update is out-of-bounds', () => {
    const g = blankGrid(3);
    const updates = [
      { row: Row.of(0), col: Col.of(0), cell: Cell.black() },
      { row: Row.of(3), col: Col.of(0), cell: Cell.black() },
    ];

    expect(() => Grid.updateCells(g, updates)).toThrow(RangeError);
    expect(g[0]![0]!.black).toBe(false);
  });

  it('Grid.updateCells applies multiple updates to the same row in one pass', () => {
    const g = blankGrid(3);
    const updates = [
      { row: Row.of(0), col: Col.of(0), cell: Cell.black() },
      { row: Row.of(0), col: Col.of(2), cell: Cell.black() },
    ];
    const result = Grid.updateCells(g, updates);

    expect(Grid.cellAt(result, Row.of(0), Col.of(0)).black).toBe(true);
    expect(Grid.cellAt(result, Row.of(0), Col.of(2)).black).toBe(true);
    expect(Cell.isWhite(Grid.cellAt(result, Row.of(0), Col.of(1)))).toBe(true);
    expect(result[0]).not.toBe(g[0]);

    const extra = Grid.updateCells(result, [
      { row: Row.of(0), col: Col.of(1), cell: Cell.black() },
    ]);
    expect(extra[0]).not.toBe(result[0]);
  });
});
