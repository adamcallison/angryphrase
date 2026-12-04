import type { Grid } from '../../src/domain/grid/Grid';
import type { GridSize } from '../../src/domain/grid/GridSize';
import { Cell } from '../../src/domain/grid/Cell';

export function whiteGrid(size: GridSize): Grid {
  const n = Number(size);
  return Array.from({ length: n }, () =>
    Array.from({ length: n }, () => Cell.white())
  );
}
