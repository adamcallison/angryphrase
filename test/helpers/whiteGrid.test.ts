import { describe, expect, it } from 'vitest';
import { Cell } from '../../src/domain/grid/Cell';
import { GridSize } from '../../src/domain/grid/GridSize';
import { whiteGrid } from './whiteGrid';

describe('whiteGrid', () => {
  it('whiteGrid(size) produces size×size grid of white cells', () => {
    const grid = whiteGrid(GridSize.of(5));
    expect(grid).toHaveLength(5);
    for (const row of grid) {
      expect(row).toHaveLength(5);
      for (const cell of row) {
        expect(cell).toEqual(Cell.white());
      }
    }
  });

  it('whiteGrid(2) and whiteGrid(25) hit the bounds', () => {
    const small = whiteGrid(GridSize.of(2));
    expect(small).toHaveLength(2);
    expect(small[0]).toHaveLength(2);

    const large = whiteGrid(GridSize.of(25));
    expect(large).toHaveLength(25);
    expect(large[0]).toHaveLength(25);
  });
});
